// utils/schemaResilientFetch.js — Résilience automatique PostgREST côté navigateur (PGRST204 / 42703)
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_SCHEMA_RETRIES = 12;

function extractMissingColumnInfo(errPayload, fallbackTable = '') {
  if (!errPayload || typeof errPayload !== 'object') return null;
  const code = String(errPayload.code || '');
  const msg = String(errPayload.message || '');
  const details = String(errPayload.details || '');
  const hint = String(errPayload.hint || '');
  const combined = `${msg} ${details} ${hint}`.trim();

  const looksLikeMissingCol =
    code === 'PGRST204' ||
    code === '42703' ||
    /could not find the ['"][^'"]+['"] column of/i.test(combined) ||
    /column .* does not exist/i.test(combined);

  if (!looksLikeMissingCol) return null;

  let m = combined.match(/could not find the ['"]([a-zA-Z0-9_]+)['"] column of ['"]([a-zA-Z0-9_.]+)['"]/i);
  if (m) {
    const tbl = m[2].includes('.') ? m[2].split('.').pop() : m[2];
    return { column: m[1], table: tbl || fallbackTable };
  }

  m = combined.match(/column ["']?([a-zA-Z0-9_]+)["']? of relation ["']?([a-zA-Z0-9_.]+)["']? does not exist/i);
  if (m) {
    const tbl = m[2].includes('.') ? m[2].split('.').pop() : m[2];
    return { column: m[1], table: tbl || fallbackTable };
  }

  m = combined.match(/column ["']?([a-zA-Z0-9_]+)\.([a-zA-Z0-9_]+)["']? does not exist/i);
  if (m) {
    return { column: m[2], table: m[1].replace(/_\d+$/, '') || fallbackTable };
  }

  m = combined.match(/column ["']([a-zA-Z0-9_]+)["'] does not exist/i);
  if (m) return { column: m[1], table: fallbackTable };

  return null;
}

function splitTopLevelSelect(str) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function extractSelectFieldName(token) {
  let clean = token.trim();
  if (clean.includes('(')) return null;
  const castIdx = clean.indexOf('::');
  if (castIdx !== -1) clean = clean.slice(0, castIdx);
  const colonIdx = clean.indexOf(':');
  if (colonIdx !== -1) clean = clean.slice(colonIdx + 1);
  const dotIdx = clean.lastIndexOf('.');
  if (dotIdx !== -1) clean = clean.slice(dotIdx + 1);
  return clean.trim();
}

function stripColumnFromSelect(selectStr, col, targetTable = '', currentRelation = '') {
  if (!selectStr || selectStr.trim() === '*') return selectStr;
  const tokens = splitTopLevelSelect(selectStr);
  let changed = false;
  const kept = [];

  for (const tok of tokens) {
    const parenIdx = tok.indexOf('(');
    if (parenIdx !== -1 && tok.endsWith(')')) {
      const prefix = tok.slice(0, parenIdx);
      const inner = tok.slice(parenIdx + 1, -1);
      let relName = prefix.trim();
      if (relName.includes(':')) relName = relName.split(':').pop();
      if (relName.includes('!')) relName = relName.split('!')[0];
      const cleanedInner = stripColumnFromSelect(inner, col, targetTable, relName);
      if (cleanedInner !== inner) changed = true;
      kept.push(`${prefix}(${cleanedInner || '*'})`);
      continue;
    }

    const fieldName = extractSelectFieldName(tok);
    const tableMatches = !targetTable || !currentRelation || currentRelation === targetTable || currentRelation.startsWith(targetTable);
    if (fieldName === col && tableMatches) {
      changed = true;
      continue;
    }
    kept.push(tok);
  }

  if (!changed) return selectStr;
  return kept.length > 0 ? kept.join(',') : '*';
}

function stripColumnFromBody(bodyStr, col) {
  if (!bodyStr || typeof bodyStr !== 'string') return { bodyStr, changed: false, isEmptyPatch: false };
  let parsed;
  try {
    parsed = JSON.parse(bodyStr);
  } catch {
    return { bodyStr, changed: false, isEmptyPatch: false };
  }

  let changed = false;
  if (Array.isArray(parsed)) {
    const nextArr = parsed.map((row) => {
      if (row && typeof row === 'object' && Object.prototype.hasOwnProperty.call(row, col)) {
        const clone = { ...row };
        delete clone[col];
        changed = true;
        return clone;
      }
      return row;
    });
    const isEmpty = nextArr.length === 0 || nextArr.every((r) => r && typeof r === 'object' && Object.keys(r).length === 0);
    return { bodyStr: changed ? JSON.stringify(nextArr) : bodyStr, changed, isEmptyPatch: isEmpty };
  }

  if (parsed && typeof parsed === 'object') {
    if (Object.prototype.hasOwnProperty.call(parsed, col)) {
      const clone = { ...parsed };
      delete clone[col];
      return { bodyStr: JSON.stringify(clone), changed: true, isEmptyPatch: Object.keys(clone).length === 0 };
    }
    return { bodyStr, changed: false, isEmptyPatch: Object.keys(parsed).length === 0 };
  }
  return { bodyStr, changed: false, isEmptyPatch: false };
}

function applyColumnStripping(urlObj, method, bodyStr, targetTable, cols) {
  let nextBody = bodyStr;
  let bodyChanged = false;
  let urlChanged = false;
  let isEmptyPatch = false;

  for (const col of cols) {
    if (nextBody && (method === 'POST' || method === 'PATCH' || method === 'PUT')) {
      const bRes = stripColumnFromBody(nextBody, col);
      if (bRes.changed) {
        nextBody = bRes.bodyStr;
        bodyChanged = true;
      }
      if (bRes.isEmptyPatch) isEmptyPatch = true;
    }

    const colParam = urlObj.searchParams.get('columns');
    if (colParam) {
      const raw = colParam.split(',');
      const kept = raw.filter((item) => item.replace(/^"|"$/g, '').trim() !== col);
      if (kept.length !== raw.length) {
        if (kept.length) urlObj.searchParams.set('columns', kept.join(','));
        else urlObj.searchParams.delete('columns');
        urlChanged = true;
      }
    }

    const sel = urlObj.searchParams.get('select');
    if (sel && sel !== '*') {
      const nextSel = stripColumnFromSelect(sel, col, targetTable, targetTable);
      if (nextSel !== sel) {
        urlObj.searchParams.set('select', nextSel);
        urlChanged = true;
      }
    }

    const ord = urlObj.searchParams.get('order');
    if (ord) {
      const raw = ord.split(',');
      const kept = raw.filter((item) => item.trim().split('.')[0] !== col);
      if (kept.length !== raw.length) {
        if (kept.length) urlObj.searchParams.set('order', kept.join(','));
        else urlObj.searchParams.delete('order');
        urlChanged = true;
      }
    }

    if (urlObj.searchParams.has(col)) {
      urlObj.searchParams.delete(col);
      urlChanged = true;
    }
  }

  return { bodyStr: nextBody, bodyChanged, urlChanged, isEmptyPatch };
}

export function createSchemaResilientFetch(baseFetch) {
  const realFetch = baseFetch || ((...args) => globalThis.fetch(...args));
  const missingColsByTable = new Map();

  const getCachedCols = (tbl) => {
    const map = missingColsByTable.get(tbl);
    if (!map) return [];
    const now = Date.now();
    const cols = [];
    for (const [c, ts] of map.entries()) {
      if (now - ts < CACHE_TTL_MS) cols.push(c);
      else map.delete(c);
    }
    return cols;
  };

  const remember = (tbl, col) => {
    if (!tbl || !col) return;
    if (!missingColsByTable.has(tbl)) missingColsByTable.set(tbl, new Map());
    missingColsByTable.get(tbl).set(col, Date.now());
  };

  return async function schemaResilientFetch(input, init = {}) {
    const rawUrl = typeof input === 'string' ? input : input?.url;
    let urlObj;
    try {
      urlObj = new URL(rawUrl);
    } catch {
      return realFetch(input, init);
    }

    const marker = '/rest/v1/';
    const idx = urlObj.pathname.indexOf(marker);
    if (idx === -1) return realFetch(input, init);
    const tail = urlObj.pathname.slice(idx + marker.length);
    if (!tail || tail.startsWith('rpc/')) return realFetch(input, init);
    const tableName = tail.split('/')[0];

    let currentMethod = String(init?.method || 'GET').toUpperCase();
    const currentHeaders = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
    let currentBody = typeof init?.body === 'string' ? init.body : undefined;
    const baseInit = { ...init };

    const cached = getCachedCols(tableName);
    if (cached.length > 0) {
      const pre = applyColumnStripping(urlObj, currentMethod, currentBody, tableName, cached);
      if (pre.bodyChanged) currentBody = pre.bodyStr;
      if (currentMethod === 'PATCH' && pre.isEmptyPatch) {
        const prefer = currentHeaders.get('prefer') || '';
        if (prefer.includes('return=representation')) {
          currentMethod = 'GET';
          currentBody = undefined;
          currentHeaders.delete('prefer');
          currentHeaders.delete('content-length');
        } else {
          return new Response(null, { status: 204, statusText: 'No Content' });
        }
      }
    }

    for (let attempt = 0; attempt <= MAX_SCHEMA_RETRIES; attempt += 1) {
      const nextInit = { ...baseInit, method: currentMethod, headers: currentHeaders };
      if (currentMethod === 'GET' || currentMethod === 'HEAD') {
        delete nextInit.body;
      } else if (currentBody !== undefined) {
        nextInit.body = currentBody;
      }

      const response = await realFetch(urlObj.toString(), nextInit);
      if (response.ok || (response.status !== 400 && response.status !== 404 && response.status !== 422)) {
        return response;
      }

      let errJson = null;
      try {
        errJson = await response.clone().json();
      } catch {
        return response;
      }

      const info = extractMissingColumnInfo(errJson, tableName);
      if (!info || !info.column) return response;

      const targetTable = info.table || tableName;
      remember(targetTable, info.column);
      remember(tableName, info.column);

      const res = applyColumnStripping(urlObj, currentMethod, currentBody, targetTable, [info.column]);
      let mutated = res.bodyChanged || res.urlChanged;
      if (!mutated) {
        const curSel = urlObj.searchParams.get('select');
        if (curSel && curSel !== '*') {
          const fallbackSel = stripColumnFromSelect(curSel, info.column, '', '');
          if (fallbackSel !== curSel) {
            urlObj.searchParams.set('select', fallbackSel);
            mutated = true;
          }
        }
      }

      if (res.bodyChanged) currentBody = res.bodyStr;
      if (currentMethod === 'PATCH' && res.isEmptyPatch) {
        const prefer = currentHeaders.get('prefer') || '';
        if (prefer.includes('return=representation')) {
          currentMethod = 'GET';
          currentBody = undefined;
          currentHeaders.delete('prefer');
          currentHeaders.delete('content-length');
          mutated = true;
        } else {
          return new Response(null, { status: 204, statusText: 'No Content' });
        }
      }

      if (!mutated) return response;
    }

    return realFetch(urlObj.toString(), { ...baseInit, method: currentMethod, headers: currentHeaders, body: currentBody });
  };
}

export function patchPostgrestPromiseMethods(client) {
  if (!client || typeof client.from !== 'function') return client;
  try {
    const sampleFilter = client.from('profiles').select('id');
    const sampleTransform = sampleFilter.limit(1);
    for (const sample of [sampleFilter, sampleTransform]) {
      let proto = Object.getPrototypeOf(sample);
      while (proto && proto !== Object.prototype) {
        if (typeof proto.then === 'function') {
          if (typeof proto.catch !== 'function') {
            proto.catch = function (onRejected) {
              return this.then(undefined, onRejected);
            };
          }
          if (typeof proto.finally !== 'function') {
            proto.finally = function (onFinally) {
              return this.then(
                (val) => Promise.resolve(typeof onFinally === 'function' ? onFinally() : undefined).then(() => val),
                (err) => Promise.resolve(typeof onFinally === 'function' ? onFinally() : undefined).then(() => {
                  throw err;
                })
              );
            };
          }
        }
        proto = Object.getPrototypeOf(proto);
      }
    }
  } catch {}
  return client;
}
