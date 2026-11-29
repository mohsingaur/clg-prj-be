const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { createApp } = require('../src/app');

function startTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'documento-test-'));
  const { app, db } = createApp({
    dbPath: ':memory:',
    uploadDocsDir: path.join(tmpDir, 'docs'),
    uploadImagesDir: path.join(tmpDir, 'images'),
  });

  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        db,
        close: () =>
          new Promise((res) => {
            server.close(() => {
              db.close();
              fs.rmSync(tmpDir, { recursive: true, force: true });
              res();
            });
          }),
      });
    });
  });
}

test('health, categories, and public documents listing & search work', async () => {
  const srv = await startTestServer();
  try {
    const health = await fetch(`${srv.baseUrl}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);

    const cats = await fetch(`${srv.baseUrl}/api/categories`).then((r) => r.json());
    assert.equal(cats.categories.length, 7);

    const docs = await fetch(`${srv.baseUrl}/api/documents?limit=10`).then((r) => r.json());
    assert.ok(docs.documents.length > 0);
    assert.ok(docs.documents.every((d) => d.status === 1 && d.approve === 1));

    const search = await fetch(`${srv.baseUrl}/api/documents/search?q=PC215`).then((r) => r.json());
    assert.ok(search.results.some((r) => r.filetmpname === 'PC215.pdf'));
  } finally {
    await srv.close();
  }
});

test('user signup, login, upload, toggle status, credits, upvote, comment, and download flow', async () => {
  const srv = await startTestServer();
  try {
    // Signup new user (gets 50 welcome credits)
    const signupRes = await fetch(`${srv.baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'alice_test',
        email: 'alice@example.com',
        password: 'secret',
        confirmPassword: 'secret',
      }),
    });
    assert.equal(signupRes.status, 201);
    const signupData = await signupRes.json();
    assert.equal(signupData.user.totalCredits, 50);

    // Legacy user login (mohsin / mohsin)
    const legacyLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'mohsin', password: 'mohsin' }),
    });
    assert.equal(legacyLogin.status, 200);

    // Upload a document as alice_test (Notes => +10 credits => 60 total)
    const form = new FormData();
    form.append('title', 'Algorithms Summary');
    form.append('categoryId', '1');
    form.append('description', 'Quick notes');
    form.append('file', new Blob(['hello pdf content'], { type: 'application/pdf' }), 'algo.pdf');

    const uploadRes = await fetch(`${srv.baseUrl}/api/account/documents`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${signupData.token}` },
      body: form,
    });
    assert.equal(uploadRes.status, 201);
    const uploadData = await uploadRes.json();
    assert.equal(uploadData.totalCredits, 60);

    // Toggle status to private => drops upload credit => 50 total
    const statusRes = await fetch(`${srv.baseUrl}/api/account/documents/${uploadData.document.fileid}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${signupData.token}` },
    });
    const statusData = await statusRes.json();
    assert.equal(statusData.status, 0);
    assert.equal(statusData.totalCredits, 50);

    // Upvote document 87 once, second upvote returns 409
    const up1 = await fetch(`${srv.baseUrl}/api/documents/87/upvote`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${signupData.token}` },
    });
    assert.equal(up1.status, 200);
    const up2 = await fetch(`${srv.baseUrl}/api/documents/87/upvote`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${signupData.token}` },
    });
    assert.equal(up2.status, 409);

    // Comment on document 87
    const comRes = await fetch(`${srv.baseUrl}/api/documents/87/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${signupData.token}`,
      },
      body: JSON.stringify({ commentText: 'Very helpful paper!' }),
    });
    assert.equal(comRes.status, 201);

    // Download document 104 (costs 60 credits, alice only has 50 -> 403)
    const failDl = await fetch(`${srv.baseUrl}/api/documents/104/download`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${signupData.token}` },
    });
    assert.equal(failDl.status, 403);

    // Download document 87 (costs 10 credits -> succeeds, balance 40)
    const okDl = await fetch(`${srv.baseUrl}/api/documents/87/download`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${signupData.token}` },
    });
    assert.equal(okDl.status, 200);
    const dlData = await okDl.json();
    assert.equal(dlData.totalCredits, 40);
  } finally {
    await srv.close();
  }
});

test('admin login, approval toggle, master data management, and queries work', async () => {
  const srv = await startTestServer();
  try {
    const loginRes = await fetch(`${srv.baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'mohsin', password: 'hello' }),
    });
    assert.equal(loginRes.status, 200);
    const { token } = await loginRes.json();

    const overview = await fetch(`${srv.baseUrl}/api/admin/overview`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then((r) => r.json());
    assert.ok(overview.stats.papers > 0);

    // Toggle faculty 5 status
    const facRes = await fetch(`${srv.baseUrl}/api/admin/faculties/5/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
    }).then((r) => r.json());
    assert.equal(facRes.fac_status, 1);

    // Approve pending file 109
    const appRes = await fetch(`${srv.baseUrl}/api/admin/papers/109/approve`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
    }).then((r) => r.json());
    assert.equal(appRes.approve, 1);

    // Submit contact query and view it as admin
    const contactRes = await fetch(`${srv.baseUrl}/api/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Tester',
        email: 'tester@example.com',
        message: 'Checking contact persistence',
      }),
    });
    assert.equal(contactRes.status, 201);

    const queries = await fetch(`${srv.baseUrl}/api/admin/queries`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then((r) => r.json());
    assert.ok(queries.queries.some((q) => q.email === 'tester@example.com'));
  } finally {
    await srv.close();
  }
});

