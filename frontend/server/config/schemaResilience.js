// config/schemaResilience.js — Résilience automatique PostgREST (PGRST204 / 42703)
// Intercepte les erreurs "Could not find the '<col>' column of '<table>' in the schema cache"
// et "column <col> does not exist", purge dynamiquement les colonnes absentes du schéma
// et réessaie la requête de manière transparente sur toutes les tables de l'application.
'use strict';

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_SCHEMA_RETRIES = 15;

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

  // 1. PostgREST PGRST204 : Could not find the 'horaires' column of 'espaces' in the schema cache
  let m = combined.match(/could not find the ['"]([a-zA-Z0-9_]+)['"] column of ['"]([a-zA-Z0-9_.]+)['"]/i);
  if (m) {
    const tbl = m[2].includes('.') ? m[2].split('.').pop() : m[2];
    return { column: m[1], table: tbl || fallbackTable };
  }

  // 2. Postgres 42703 : column "horaires" of relation "espaces" does not exist
  m = combined.match(/column ["']?([a-zA-Z0-9_]+)["']? of relation ["']?([a-zA-Z0-9_.]+)["']? does not exist/i);
  if (m) {
    const tbl = m[2].includes('.') ? m[2].split('.').pop() : m[2];
    return { column: m[1], table: tbl || fallbackTable };
  }

  // 3. Postgres 42703 : column espaces.horaires does not exist (ou espaces_1.horaires)
  m = combined.match(/column ["']?([a-zA-Z0-9_]+)\.([a-zA-Z0-9_]+)["']? does not exist/i);
  if (m) {
    const rawTbl = m[1].replace(/_\d+$/, '');
    return { column: m[2], table: rawTbl || fallbackTable };
  }

  // 4. Postgres générique : column "horaires" does not exist
  m = combined.match(/column ["']([a-zA-Z0-9_]+)["'] does not exist/i);
  if (m) {
    return { column: m[1], table: fallbackTable };
  }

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
  // Exemples: "horaires", "alias:horaires", "horaires::text", "alias:horaires::text", "espaces.horaires"
  let clean = token.trim();
  const parenIdx = clean.indexOf('(');
  if (parenIdx !== -1) return null; // Relation imbriquée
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
      // Extraire le nom de la table/relation avant ! ou :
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

function stripColumnFromColumnsParam(columnsParam, col) {
  if (!columnsParam) return { value: columnsParam, changed: false };
  const raw = columnsParam.split(',');
  const kept = raw.filter((item) => item.replace(/^"|"$/g, '').trim() !== col);
  if (kept.length === raw.length) return { value: columnsParam, changed: false };
  return { value: kept.join(','), changed: true };
}

function stripColumnFromOrderParam(orderParam, col) {
  if (!orderParam) return { value: orderParam, changed: false };
  const raw = orderParam.split(',');
  const kept = raw.filter((item) => {
    const field = item.trim().split('.')[0];
    return field !== col;
  });
  if (kept.length === raw.length) return { value: orderParam, changed: false };
  return { value: kept.join(','), changed: true };
}

function stripColumnFromBody(bodyStr, col) {
  if (!bodyStr || typeof bodyStr !== 'string') {
    return { bodyStr, changed: false, isEmptyPatch: false };
  }
  let parsed;
  try {
    parsed = JSON.parse(bodyStr);
  } catch (_) {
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
    return {
      bodyStr: changed ? JSON.stringify(nextArr) : bodyStr,
      changed,
      isEmptyPatch: isEmpty,
    };
  }

  if (parsed && typeof parsed === 'object') {
    const hasKey = Object.prototype.hasOwnProperty.call(parsed, col);
    if (hasKey) {
      const clone = { ...parsed };
      delete clone[col];
      changed = true;
      return {
        bodyStr: JSON.stringify(clone),
        changed: true,
        isEmptyPatch: Object.keys(clone).length === 0,
      };
    }
    return {
      bodyStr,
      changed: false,
      isEmptyPatch: Object.keys(parsed).length === 0,
    };
  }

  return { bodyStr, changed: false, isEmptyPatch: false };
}

function stripMissingColumnsFromRequest(urlObj, init, tableName, cachedCols) {
  let bodyStr = typeof init?.body === 'string' ? init.body : null;
  let method = String(init?.method || 'GET').toUpperCase();
  let urlChanged = false;
  let bodyChanged = false;
  let isEmptyPatch = false;

  for (const col of cachedCols) {
    if (bodyStr && (method === 'POST' || method === 'PATCH' || method === 'PUT')) {
      const bRes = stripColumnFromBody(bodyStr, col);
      if (bRes.changed) {
        bodyStr = bRes.bodyStr;
        bodyChanged = true;
      }
      if (bRes.isEmptyPatch) isEmptyPatch = true;
    }

    const colParam = urlObj.searchParams.get('columns');
    if (colParam) {
      const cRes = stripColumnFromColumnsParam(colParam, col);
      if (cRes.changed) {
        if (cRes.value) urlObj.searchParams.set('columns', cRes.value);
        else urlObj.searchParams.delete('columns');
        urlChanged = true;
      }
    }

    const selectParam = urlObj.searchParams.get('select');
    if (selectParam && selectParam !== '*') {
      const nextSelect = stripColumnFromSelect(selectParam, col, tableName, tableName);
      if (nextSelect !== selectParam) {
        urlObj.searchParams.set('select', nextSelect);
        urlChanged = true;
      }
    }

    const orderParam = urlObj.searchParams.get('order');
    if (orderParam) {
      const oRes = stripColumnFromOrderParam(orderParam, col);
      if (oRes.changed) {
        if (oRes.value) urlObj.searchParams.set('order', oRes.value);
        else urlObj.searchParams.delete('order');
        urlChanged = true;
      }
    }

    if (urlObj.searchParams.has(col)) {
      urlObj.searchParams.delete(col);
      urlChanged = true;
    }
  }

  return { bodyStr, urlChanged, bodyChanged, isEmptyPatch };
}

function createSchemaResilientFetch(baseFetch) {
  const realFetch = baseFetch || globalThis.fetch.bind(globalThis);
  // tableName -> Map<colName, timestampMs>
  const missingColsByTable = new Map();

  const getCachedCols = (tableName) => {
    const tableMap = missingColsByTable.get(tableName);
    if (!tableMap) return [];
    const now = Date.now();
    const active = [];
    for (const [col, ts] of tableMap.entries()) {
      if (now - ts < CACHE_TTL_MS) active.push(col);
      else tableMap.delete(col);
    }
    return active;
  };

  const rememberMissingCol = (tableName, col) => {
    if (!tableName || !col) return;
    if (!missingColsByTable.has(tableName)) {
      missingColsByTable.set(tableName, new Map());
    }
    missingColsByTable.get(tableName).set(col, Date.now());
  };

  return async function schemaResilientFetch(input, init = {}) {
    const rawUrl = typeof input === 'string' ? input : input?.url;
    let urlObj;
    try {
      urlObj = new URL(rawUrl);
    } catch (_) {
      return realFetch(input, init);
    }

    // Ne traiter que les appels PostgREST REST sur tables (pas /rpc/, /auth/, /storage/)
    const restMarker = '/rest/v1/';
    const restIdx = urlObj.pathname.indexOf(restMarker);
    if (restIdx === -1) {
      return realFetch(input, init);
    }
    const restTail = urlObj.pathname.slice(restIdx + restMarker.length);
    if (!restTail || restTail.startsWith('rpc/')) {
      return realFetch(input, init);
    }
    const tableName = restTail.split('/')[0];

    let currentMethod = String(init?.method || 'GET').toUpperCase();
    let currentHeaders = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
    let currentBody = typeof init?.body === 'string' ? init.body : undefined;
    const baseInit = { ...init };

    // Appliquer le cache préventif si des colonnes absentes sont déjà connues sur cette table
    const cachedCols = getCachedCols(tableName);
    if (cachedCols.length > 0) {
      const pre = stripMissingColumnsFromRequest(urlObj, { method: currentMethod, body: currentBody }, tableName, cachedCols);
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
      const nextInit = {
        ...baseInit,
        method: currentMethod,
        headers: currentHeaders,
      };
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
      } catch (_) {
        return response;
      }

      const info = extractMissingColumnInfo(errJson, tableName);
      if (!info || !info.column) {
        return response;
      }

      const targetTable = info.table || tableName;
      rememberMissingCol(targetTable, info.column);
      rememberMissingCol(tableName, info.column);

      const stripped = stripMissingColumnsFromRequest(
        urlObj,
        { method: currentMethod, body: currentBody },
        targetTable,
        [info.column]
      );

      // Si stripping sur select n'a rien changé (ex: relation imbriquée), réessayer avec wildcard top-level ou même table
      let mutated = stripped.bodyChanged || stripped.urlChanged;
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

      if (stripped.bodyChanged) {
        currentBody = stripped.bodyStr;
      }

      if (currentMethod === 'PATCH' && stripped.isEmptyPatch) {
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

      if (!mutated) {
        return response;
      }
    }

    return realFetch(urlObj.toString(), { ...baseInit, method: currentMethod, headers: currentHeaders, body: currentBody });
  };
}

function patchPostgrestPromiseMethods(client) {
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
  } catch (_) {}
  return client;
}

module.exports = {
  createSchemaResilientFetch,
  extractMissingColumnInfo,
  stripColumnFromSelect,
  patchPostgrestPromiseMethods,
};
