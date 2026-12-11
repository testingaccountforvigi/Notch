'use strict';
require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const db = require('./db');

const app = express();
app.use(express.json());

const fail = (res, status, error, field) => res.status(status).json(field ? { error, field } : { error });
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error(e); fail(res, 500, 'The server hit a problem. Try again.'); });
const clean = (b) => ({ name: String(b.name || '').trim(), due: String(b.due || '') });

app.get('/api/health', (req, res) => res.json({ ok: true, app: 'notch' }));

app.post('/api/register', wrap(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!name) return fail(res, 400, 'Enter your name so we can greet you.', 'name');
  if (!email.includes('@')) return fail(res, 400, 'Enter an email like name@college.edu.', 'email');
  if (password.length < 8) return fail(res, 400, 'Use at least 8 characters.', 'password');
  try {
    const user = await db.createUser({ id: crypto.randomUUID(), name, email, password });
    res.status(201).json({ user });
  } catch (e) {
    if (e.code === 'EMAIL_TAKEN') return fail(res, 409, 'That email already has an account. Log in instead.', 'email');
    throw e;
  }
}));

app.post('/api/login', wrap(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const u = await db.findUserByEmail(email);
  if (!u) return fail(res, 404, 'No account uses that email. Make one first.', 'email');
  if (u.password !== password) return fail(res, 401, 'That password is not right.', 'password');
  res.json({ user: { id: u.id, name: u.name, email: u.email } });
}));

app.get('/api/users/:uid/assignments', wrap(async (req, res) => {
  res.json({ assignments: await db.listAssignments(req.params.uid) });
}));
app.post('/api/users/:uid/assignments', wrap(async (req, res) => {
  const v = clean(req.body);
  if (!v.name) return fail(res, 400, 'Give the assignment a name.', 'name');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.due)) return fail(res, 400, 'Pick a due date.', 'due');
  const a = await db.addAssignment(req.params.uid, { id: crypto.randomUUID(), ...v });
  if (!a) return fail(res, 404, 'That account does not exist.');
  res.status(201).json({ assignment: a });
}));
app.put('/api/users/:uid/assignments/:id', wrap(async (req, res) => {
  const v = clean(req.body);
  if (!v.name) return fail(res, 400, 'Give the assignment a name.', 'name');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.due)) return fail(res, 400, 'Pick a due date.', 'due');
  const a = await db.updateAssignment(req.params.uid, req.params.id, v);
  if (!a) return fail(res, 404, 'That assignment no longer exists.');
  res.json({ assignment: a });
}));
app.delete('/api/users/:uid/assignments/:id', wrap(async (req, res) => {
  if (!(await db.deleteAssignment(req.params.uid, req.params.id))) return fail(res, 404, 'That assignment no longer exists.');
  res.json({ ok: true });
}));

app.use(express.static(path.join(__dirname, 'public')));

module.exports = app;
if (require.main === module) {
  db.init().then(() => {
    const port = Number(process.env.PORT) || 3000;
    app.listen(port, () => console.log(`Notch is running at http://localhost:${port} (Neo4j connected)`));
  }).catch((e) => { console.error('\nCould not connect to Neo4j:\n  ' + e.message + '\n'); process.exit(1); });
}
