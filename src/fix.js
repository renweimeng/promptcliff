// Opt in by copying settings. Only the documented Bash response shape is modified.
export const settings = {
  permissions: { deny: ['Read(./coverage/**)', 'Read(./dist/**)'] },
  hooks: {
    PostToolUse: [{ matcher: '^Bash$', hooks: [{ type: 'command', command: 'promptcliff hook' }] }],
  },
}

export function trimResponse(e) {
  const r = e?.tool_response
  if (
    e?.hook_event_name !== 'PostToolUse' ||
    e.tool_name !== 'Bash' ||
    !r ||
    Array.isArray(r) ||
    typeof r.stdout !== 'string' ||
    typeof r.stderr !== 'string' ||
    r.interrupted !== false ||
    r.stderr !== '' ||
    r.isImage !== false ||
    r.backgroundTaskId ||
    r.stdout.length <= 16000 ||
    r.stdout.includes('\0')
  )
    return {}
  const stdout =
    r.stdout.slice(0, 10000) +
    '\n[promptcliff omitted ' +
    (r.stdout.length - 15000) +
    ' UTF-16 units. Narrow the command for full detail.]\n' +
    r.stdout.slice(-5000)
  return {
    hookSpecificOutput: {
      hookEventName: 'PostToolUse',
      updatedToolOutput: { ...r, stdout: stdout.toWellFormed() },
    },
  }
}

export async function hook(stdin) {
  let s = '',
    skip = false
  stdin.setEncoding('utf8')
  for await (const chunk of stdin) {
    if (s.length + chunk.length > 4 * 1024 * 1024) skip = true
    if (!skip) s += chunk
  }
  if (skip) return {}
  try {
    return trimResponse(JSON.parse(s))
  } catch {
    return {}
  }
}
