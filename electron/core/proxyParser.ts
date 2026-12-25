import { ParsedProxyInput, ProxyProtocol } from '../shared/types';

function isValidPort(portNum: number): boolean {
  return Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535;
}

function safeDecode(val: string): string {
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

function makeError(raw: string, error: string): ParsedProxyInput {
  return {
    raw,
    valid: false,
    error,
    protocol: 'socks5',
    hasExplicitScheme: false,
    host: '',
    port: 0,
    username: null,
    password: null,
  };
}

function splitHostPort(hostPortPart: string): { host: string; port: number } | null {
  const trimmed = hostPortPart.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('[')) {
    const endBracket = trimmed.indexOf(']');
    if (endBracket <= 1) return null;
    const host = trimmed.slice(1, endBracket).trim();
    const rest = trimmed.slice(endBracket + 1);
    if (!rest.startsWith(':')) return null;
    const port = Number(rest.slice(1));
    if (!host || !isValidPort(port)) return null;
    return { host, port };
  }
  const colonIdx = trimmed.lastIndexOf(':');
  if (colonIdx <= 0) return null;
  const host = trimmed.slice(0, colonIdx).trim();
  const port = Number(trimmed.slice(colonIdx + 1).trim());
  if (!host || !isValidPort(port)) return null;
  return { host, port };
}

export function parseProxyLine(rawLine: string): ParsedProxyInput {
  const raw = rawLine.trim();
  if (!raw) return makeError(raw, 'Empty line');

  // Case 1: Explicit scheme (socks5://, socks5h://, http://, https://)
  const schemeMatch = raw.match(/^(socks5h?|https?):\/\/(.+)$/i);
  if (schemeMatch) {
    const rawProto = schemeMatch[1].toLowerCase();
    const protocol: ProxyProtocol =
      rawProto.startsWith('socks5') ? 'socks5' : rawProto === 'https' ? 'https' : 'http';
    const rest = schemeMatch[2].replace(/\/+$/, '');

    const atIdx = rest.lastIndexOf('@');
    if (atIdx >= 0) {
      const authPart = rest.slice(0, atIdx);
      const hp = splitHostPort(rest.slice(atIdx + 1));
      if (!hp) return makeError(raw, 'Invalid host or port in URL');
      const authColon = authPart.indexOf(':');
      const username = authColon >= 0 ? safeDecode(authPart.slice(0, authColon)) : safeDecode(authPart);
      const password = authColon >= 0 ? safeDecode(authPart.slice(authColon + 1)) : '';
      return {
        raw,
        valid: true,
        protocol,
        hasExplicitScheme: true,
        host: hp.host,
        port: hp.port,
        username: username || null,
        password: password || null,
      };
    }

    const hp = splitHostPort(rest);
    if (!hp) return makeError(raw, 'Invalid host or port in URL');
    return {
      raw,
      valid: true,
      protocol,
      hasExplicitScheme: true,
      host: hp.host,
      port: hp.port,
      username: null,
      password: null,
    };
  }

  // Case 2: user:pass@host:port (no scheme -> auto-detect SOCKS5 then HTTP)
  if (raw.includes('@')) {
    const atIdx = raw.lastIndexOf('@');
    const authPart = raw.slice(0, atIdx);
    const hp = splitHostPort(raw.slice(atIdx + 1));
    if (!hp) return makeError(raw, 'Expected user:pass@host:port');
    const authColon = authPart.indexOf(':');
    const username = authColon >= 0 ? safeDecode(authPart.slice(0, authColon)) : safeDecode(authPart);
    const password = authColon >= 0 ? safeDecode(authPart.slice(authColon + 1)) : '';
    return {
      raw,
      valid: true,
      protocol: 'socks5',
      hasExplicitScheme: false,
      host: hp.host,
      port: hp.port,
      username: username || null,
      password: password || null,
    };
  }

  // Case 3: host:port or host:port:user:pass (no scheme -> auto-detect SOCKS5 then HTTP)
  const parts = raw.split(':');
  if (parts.length === 2) {
    const host = parts[0].trim();
    const port = Number(parts[1].trim());
    if (!host || !isValidPort(port)) return makeError(raw, 'Invalid host:port');
    return {
      raw,
      valid: true,
      protocol: 'socks5',
      hasExplicitScheme: false,
      host,
      port,
      username: null,
      password: null,
    };
  }

  if (parts.length >= 4) {
    const host = parts[0].trim();
    const port = Number(parts[1].trim());
    const username = parts[2];
    const password = parts.slice(3).join(':');
    if (!host || !isValidPort(port)) return makeError(raw, 'Invalid host:port:user:pass');
    return {
      raw,
      valid: true,
      protocol: 'socks5',
      hasExplicitScheme: false,
      host,
      port,
      username: username || null,
      password: password || null,
    };
  }

  return makeError(raw, 'Unrecognized proxy format');
}

export function parseProxyBulkText(text: string): ParsedProxyInput[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'))
    .map(parseProxyLine);
}
