// Spark-compatible maintenance job. No HTTP endpoint, Auth writes or client secrets.
const admin = require('firebase-admin');

async function clearQuery(db, query) {
  for (;;) {
    const page = await query.limit(300).get();
    if (page.empty) break;
    const batch = db.batch();
    page.docs.forEach(d => batch.delete(d.ref));
    await batch.commit();
  }
}

async function cleanup(db, uid, email, requestedAt) {
  const root = db.collection('users').doc(uid);
  const joined = await root.collection('joined').get();
  for (const pointer of joined.docs) {
    const owner = pointer.get('ownerUid');
    if (typeof owner !== 'string' || !owner || owner.includes('/')) continue;
    const group = db.collection('users').doc(owner).collection('sessions').doc(pointer.id);
    await db.runTransaction(async tx => {
      const data = (await tx.get(group)).data();
      if (data?.members?.[uid]) {
        tx.update(group, new admin.firestore.FieldPath('members', uid), admin.firestore.FieldValue.delete());
      }
    });
  }
  for (const [col, field] of [['expenses', 'userId'], ['sessions', 'userId'], ['invites', 'ownerUid']]) {
    await clearQuery(db, db.collection(col).where(field, '==', uid));
  }
  if (email) {
    const invites = await db.collection('invites').where('email', '==', email).get();
    for (const invite of invites.docs) {
      if (invite.updateTime.toMillis() <= requestedAt.toMillis()) {
        await invite.ref.delete({ lastUpdateTime: invite.updateTime });
      }
    }
  }
  await db.recursiveDelete(root);
}

// Allow previously issued sessions to expire. A request can also mean that
// the password check succeeded but the subsequent Auth deletion failed.
async function processRequest(auth, request, apply = false, now = Date.now()) {
  const { email, requestedAt } = request.data();
  const uid = request.id;
  if (!requestedAt?.toMillis || typeof email !== 'string' || !email) throw new Error('Invalid request');
  const age = now - requestedAt.toMillis();
  if (age < 2 * 60 * 60 * 1000) return 'waiting';
  const precondition = { lastUpdateTime: request.updateTime };
  try {
    await auth.getUser(uid);
  } catch (err) {
    if (err.code !== 'auth/user-not-found') throw err;
    if (!apply) return 'eligible';
    const latest = await request.ref.get();
    if (!latest.exists || !latest.updateTime.isEqual(request.updateTime)) return 'changed';
    await cleanup(request.ref.firestore, uid, email, requestedAt);
    // Always last. If any step fails, the same work can safely run again.
    await request.ref.delete(precondition);
    return 'cleaned';
  }
  // Never touch a live user's data. Expire only an abandoned request.
  if (apply && age > 86400000) await request.ref.delete(precondition);
  return 'active';
}

let phase = 'initialization';
async function main() {
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error('Use the isolated test script for emulators');
  }
  const app = admin.initializeApp({ projectId: 'mates-ffbb1' });
  try {
    const apply = process.argv.includes('--apply');
    // Check Auth lookup access even on days when the deletion queue is empty.
    if (!apply) {
      phase = 'Auth lookup';
      try {
        await app.auth().getUser('billbuddy-preview-' + require('node:crypto').randomUUID());
      } catch (err) {
        if (err.code !== 'auth/user-not-found') throw err;
      }
    }
    const results = {};
    phase = 'Firestore queue read';
    const snapshot = await app.firestore().collection('accountDeletionRequests').get();
    phase = 'request processing';
    for (const request of snapshot.docs) {
      try {
        const status = await processRequest(app.auth(), request, apply);
        results[status] = (results[status] || 0) + 1;
      } catch (err) {
        console.error('Cleanup deferred', err.code || 'unknown error');
        process.exitCode = 1;
      }
    }
    console.log(apply ? 'Applied' : 'Dry run', results);
  } finally {
    await app.delete();
  }
}

module.exports = { processRequest };
if (require.main === module) main().catch(err => {
  // Public CI logs must not contain tokens, user IDs or request contents.
  const code = String(err.code || 'unknown').replace(/[^a-z0-9_/-]/gi, '').slice(0, 60);
  console.error('::error::Cleanup failed during ' + phase + ' (' + code + ')');
  process.exitCode = 1;
});
