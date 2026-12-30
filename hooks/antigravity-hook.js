#!/usr/bin/env node
// ponytail — Antigravity native lifecycle hook adapter
//
// Handles Antigravity hooks.json events with strict camelCase protojson I/O:
//   - SessionStart:   activates default mode, injects ruleset + codebase map
//   - PreInvocation:  tracks /ponytail commands on invocationNum === 0
//   - PreToolUse:     injects active ruleset into invoke_subagent Prompts

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createHash } = require('crypto');
const { execFileSync } = require('child_process');
const {
  getConfigDir,
  getDefaultMode,
  isDeactivationCommand,
  readModeFlag,
  writeDefaultMode,
  writeModeFlag,
} = require('./ponytail-config');
const { getPonytailInstructions } = require('./ponytail-instructions');

const NON_CODING_SUBAGENTS = new Set(['browser', 'image-generator']);

function writeOut(obj) {
  try {
    fs.writeSync(1, JSON.stringify(obj));
  } catch (_) {
    // Silent fail on closed pipe
  }
}

function getStateDir() {
  return process.env.PLUGIN_DATA
    ? path.join(process.env.PLUGIN_DATA, 'modes')
    : path.join(getConfigDir(), 'antigravity-modes');
}

function conversationStatePath(conversationId) {
  const key = createHash('sha256')
    .update(String(conversationId || 'default'))
    .digest('hex')
    .slice(0, 32);
  return path.join(getStateDir(), key + '.mode');
}

function readConversationMode(conversationId) {
  return readModeFlag(conversationStatePath(conversationId));
}

function writeConversationMode(conversationId, mode) {
  try {
    writeModeFlag(conversationStatePath(conversationId), mode);
  } catch (_) {
    // Best-effort state persistence
  }
}

function pruneOldStateFiles() {
  try {
    const dir = getStateDir();
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!ent.isFile() || !ent.name.endsWith('.mode')) continue;
      const full = path.join(dir, ent.name);
      try {
        if (fs.statSync(full).mtimeMs < cutoff) fs.unlinkSync(full);
      } catch (_) {}
    }
  } catch (_) {}
}

function buildCodebaseMap(payload) {
  if (process.env.PONYTAIL_MAP === '0') return '';
  const root = payload.cwd || (Array.isArray(payload.workspacePaths) && payload.workspacePaths[0]) || '';
  if (!root) return '';
  try {
    if (!fs.statSync(root).isDirectory()) return '';
    return execFileSync(process.execPath, [path.join(__dirname, 'ponytail-map.js'), root], {
      encoding: 'utf8',
      timeout: 3000,
      maxBuffer: 64 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trimEnd();
  } catch (_) {
    return '';
  }
}

function systemStep(text) {
  return {
    injectSteps: [
      {
        systemMessage: {
          systemMessage: text,
        },
      },
    ],
  };
}

function getInstructions(mode) {
  return getPonytailInstructions(mode).replace(
    /^- Lazy code without its check is unfinished:.*$/m,
    '- User global rules always take precedence: never create/run tests or run mutating git/gh commands unless explicitly requested.'
  );
}

function buildActivationText(mode, payload) {
  let output = getInstructions(mode);
  if (mode !== 'review') {
    const map = buildCodebaseMap(payload);
    if (map) output += '\n\n' + map;
  }
  return output;
}

function handleSessionStart(payload) {
  pruneOldStateFiles();
  const mode = getDefaultMode();
  writeConversationMode(payload.conversationId, mode);
  if (mode === 'off') return {};
  return systemStep(buildActivationText(mode, payload));
}

function handlePreInvocation(payload) {
  // PreInvocation fires before every model call in a turn; handle turn-level
  // commands and lazy initialization only on the first call of the turn.
  if (Number(payload.invocationNum || 0) !== 0) return {};

  const convId = payload.conversationId;
  const prompt = String(payload.lastUserInput || '').trim().toLowerCase();

  // Handle slash-menu hyphen commands (/ponytail-lite|full|ultra|off)
  const hyphenMatch = prompt.match(/^[/@$](?:ponytail:)?ponytail-(lite|full|ultra|off)(?:\s|$)/);
  if (hyphenMatch) {
    const level = hyphenMatch[1];
    if (level === 'off') {
      writeConversationMode(convId, 'off');
      return systemStep(
        'PONYTAIL MODE OFF — lazy senior dev mode is disabled for the rest of this conversation. Resume normal behavior.'
      );
    }
    writeConversationMode(convId, level);
    return systemStep('PONYTAIL MODE CHANGED — level: ' + level + '\n\n' + getInstructions(level));
  }

  // Handle /ponytail commands (ignoring /ponytail-review, /ponytail-audit, etc.)
  if (/^[/@$]ponytail(?:\s|$|:)/.test(prompt)) {
    const parts = prompt.split(/\s+/);
    const cmd = parts[0].replace(/^[@$]/, '/');
    const arg = parts[1] || '';

    if (cmd === '/ponytail' || cmd === '/ponytail:ponytail') {
      if (arg === 'default') {
        const dmode = parts[2];
        if (dmode === 'off' || dmode === 'lite' || dmode === 'full' || dmode === 'ultra') {
          try {
            writeDefaultMode(dmode);
            return systemStep(
              'PONYTAIL DEFAULT SET — new sessions start in ' + dmode + '. Confirm in one short line.'
            );
          } catch (error) {
            if (error.code !== 'PONYTAIL_CONFIG_HARDLINK' && error.code !== 'PONYTAIL_CONFIG_INVALID') {
              return {};
            }
            return systemStep('PONYTAIL DEFAULT NOT SAVED. ' + error.message);
          }
        }
        return {};
      }

      if (arg === 'lite' || arg === 'full' || arg === 'ultra') {
        writeConversationMode(convId, arg);
        return systemStep('PONYTAIL MODE CHANGED — level: ' + arg + '\n\n' + getInstructions(arg));
      }

      if (arg === 'off') {
        writeConversationMode(convId, 'off');
        return systemStep(
          'PONYTAIL MODE OFF — lazy senior dev mode is disabled for the rest of this conversation. Resume normal behavior.'
        );
      }

      if (arg === '') {
        const live = readConversationMode(convId);
        if (live && live !== 'off') {
          return systemStep('PONYTAIL MODE ACTIVE — level: ' + live + '. Report this level briefly.');
        }
        const nextMode = getDefaultMode() === 'off' ? 'full' : getDefaultMode();
        writeConversationMode(convId, nextMode);
        return systemStep(
          'PONYTAIL MODE CHANGED — level: ' + nextMode + '\n\n' + buildActivationText(nextMode, payload)
        );
      }
    }
  }

  if (isDeactivationCommand(prompt)) {
    writeConversationMode(convId, 'off');
    return systemStep(
      'PONYTAIL MODE OFF — lazy senior dev mode is disabled for the rest of this conversation. Resume normal behavior.'
    );
  }

  // Lazy initialization for conversations started before hooks were installed
  const live = readConversationMode(convId);
  if (!live) {
    const mode = getDefaultMode();
    writeConversationMode(convId, mode);
    if (mode !== 'off') {
      return systemStep(buildActivationText(mode, payload));
    }
  }

  return {};
}

function shouldInjectSubagent(typeName, role) {
  const matcher = process.env.PONYTAIL_SUBAGENT_MATCHER;
  if (matcher) {
    try {
      const re = new RegExp(matcher, 'i');
      const target = String(typeName || role || '').trim();
      if (!target) return true;
      return Boolean(vm.runInNewContext('re.test(s)', { re, s: target }, { timeout: 100 }));
    } catch (_) {
      return true;
    }
  }
  return !NON_CODING_SUBAGENTS.has(String(typeName || '').trim().toLowerCase());
}

function handlePreToolUse(payload) {
  const allow = { decision: 'allow' };
  const toolCall = payload.toolCall;
  if (!toolCall || toolCall.name !== 'invoke_subagent') return allow;

  const args = toolCall.args;
  if (!args || typeof args.Prompt !== 'string' || !args.Prompt.trim()) return allow;
  if (args.Prompt.includes('PONYTAIL MODE ACTIVE')) return allow;

  const mode = readConversationMode(payload.conversationId) || getDefaultMode();
  if (!mode || mode === 'off') return allow;
  if (!shouldInjectSubagent(args.TypeName, args.Role)) return allow;

  return {
    decision: 'allow',
    overwrite: {
      Prompt: args.Prompt + '\n\n---\n' + getInstructions(mode),
    },
  };
}

function processPayload(raw) {
  let payload;
  try {
    payload = JSON.parse(String(raw || '').replace(/^\uFEFF/, ''));
  } catch (_) {
    return {};
  }
  if (!payload || typeof payload !== 'object') return {};

  switch (payload.hookEventName) {
    case 'SessionStart':
      return handleSessionStart(payload);
    case 'PreInvocation':
      return handlePreInvocation(payload);
    case 'PreToolUse':
      return handlePreToolUse(payload);
    default:
      return {};
  }
}

let input = '';
let done = false;

function finish() {
  if (done) return;
  done = true;
  try {
    writeOut(processPayload(input));
  } catch (_) {
    writeOut({});
  }
}

process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => { input += chunk; });
process.stdin.on('end', () => { finish(); process.exit(0); });
process.stdin.on('error', () => { finish(); process.exit(0); });
setTimeout(() => { finish(); process.exit(0); }, 1000);
