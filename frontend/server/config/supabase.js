// config/supabase.js — Clients Supabase partagés
const { createClient } = require('@supabase/supabase-js');
const { createSchemaResilientFetch, patchPostgrestPromiseMethods } = require('./schemaResilience');
require('dotenv').config();

const resilientFetch = createSchemaResilientFetch();

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || supabaseAnonKey;

if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
  console.error('Variables SUPABASE_URL, SUPABASE_ANON_KEY et SUPABASE_SERVICE_ROLE_KEY requises.');
}

// Client admin (service role) — contourne le RLS
const supabaseAdmin = patchPostgrestPromiseMethods(
  createClient(
    supabaseUrl || 'https://knekaeqnasweyrrhtimb.supabase.co',
    supabaseServiceKey || supabaseAnonKey || 'dummy',
    { global: { fetch: resilientFetch } }
  )
);

// Assurer l'existence des buckets de stockage publics (images, avatars, documents)
async function ensureStorageBucket() {
  const buckets = ['coworking-images', 'avatars', 'documents'];
  for (const bucketName of buckets) {
    try {
      const { error } = await supabaseAdmin.storage.createBucket(bucketName, { public: true });
      if (error) {
        if (error.message && (error.message.includes('already exists') || error.message.includes('Duplicate'))) {
          // Déjà présent
        } else {
          console.warn(`⚠️ Bucket "${bucketName}" non créé:`, error.message);
        }
      } else {
        console.log(`🚀 Bucket "${bucketName}" créé avec succès.`);
      }
    } catch (e) {
      // Ignorer
    }
  }
}

// Crée un client user authentifié à partir du token JWT (respecte le RLS)
function getUserClient(token) {
  return patchPostgrestPromiseMethods(
    createClient(supabaseUrl, supabaseAnonKey, {
      global: {
        headers: { Authorization: `Bearer ${token}` },
        fetch: resilientFetch,
      },
    })
  );
}

// Client anonyme (respecte le RLS)
const supabaseAnon = patchPostgrestPromiseMethods(
  createClient(supabaseUrl, supabaseAnonKey, {
    global: { fetch: resilientFetch },
  })
);

module.exports = {
  supabaseAdmin,
  supabaseAnon,
  getUserClient,
  ensureStorageBucket,
  supabaseUrl,
  supabaseAnonKey,
  supabaseServiceKey,
};
