'use strict';
// Every Neo4j query lives here.
//   (:User {id, name, email, password, createdAt})-[:HAS_ASSIGNMENT]->(:Assignment {id, name, due, createdAt})
// Passwords are stored as plain text on purpose (simple project, no security layer).

const neo4j = require('neo4j-driver');
let driver = null;
let database;

function resolveUri() {
  if (process.env.NEO4J_URI) return process.env.NEO4J_URI.trim();
  const id = (process.env.NEO4J_INSTANCE_ID || '').trim();
  return id ? `neo4j+s://${id}.databases.neo4j.io` : '';
}

async function init() {
  const uri = resolveUri();
  const user = (process.env.NEO4J_USERNAME || 'neo4j').trim();
  const pass = process.env.NEO4J_PASSWORD || '';
  if (!uri || !pass) throw new Error('Neo4j is not set up. Fill in NEO4J_INSTANCE_ID and NEO4J_PASSWORD in .env.');
  database = (process.env.NEO4J_DATABASE || '').trim() || undefined;
  driver = neo4j.driver(uri, neo4j.auth.basic(user, pass), { disableLosslessIntegers: true });
  await driver.verifyConnectivity({ database });
  await run('CREATE CONSTRAINT user_email IF NOT EXISTS FOR (u:User) REQUIRE u.email IS UNIQUE', {}, true);
}

async function run(query, params = {}, write = false) {
  const session = driver.session({ database, defaultAccessMode: write ? neo4j.session.WRITE : neo4j.session.READ });
  try { return (await session.run(query, params)).records; } finally { await session.close(); }
}

const asg = (n) => ({ id: n.id, name: n.name, due: n.due });

async function createUser({ id, name, email, password }) {
  try {
    await run('CREATE (u:User {id: $id, name: $name, email: $email, password: $password, createdAt: datetime()})',
      { id, name, email, password }, true);
  } catch (e) {
    if (e && e.code === 'Neo.ClientError.Schema.ConstraintValidationFailed') { const err = new Error('EMAIL_TAKEN'); err.code = 'EMAIL_TAKEN'; throw err; }
    throw e;
  }
  return { id, name, email };
}
async function findUserByEmail(email) {
  const r = await run('MATCH (u:User {email: $email}) RETURN u', { email });
  return r.length ? r[0].get('u').properties : null;
}
async function listAssignments(userId) {
  const r = await run('MATCH (:User {id: $userId})-[:HAS_ASSIGNMENT]->(a:Assignment) RETURN a ORDER BY a.due, a.name', { userId });
  return r.map((x) => asg(x.get('a').properties));
}
async function addAssignment(userId, { id, name, due }) {
  const r = await run(
    `MATCH (u:User {id: $userId})
     CREATE (u)-[:HAS_ASSIGNMENT]->(a:Assignment {id: $id, name: $name, due: $due, createdAt: datetime()})
     RETURN a`, { userId, id, name, due }, true);
  return r.length ? asg(r[0].get('a').properties) : null;
}
async function updateAssignment(userId, id, { name, due }) {
  const r = await run(
    `MATCH (:User {id: $userId})-[:HAS_ASSIGNMENT]->(a:Assignment {id: $id})
     SET a.name = $name, a.due = $due RETURN a`, { userId, id, name, due }, true);
  return r.length ? asg(r[0].get('a').properties) : null;
}
async function deleteAssignment(userId, id) {
  const r = await run(
    `MATCH (:User {id: $userId})-[:HAS_ASSIGNMENT]->(a:Assignment {id: $id})
     WITH a, a.id AS aid DETACH DELETE a RETURN count(aid) AS n`, { userId, id }, true);
  return r[0].get('n') > 0;
}

module.exports = { init, createUser, findUserByEmail, listAssignments, addAssignment, updateAssignment, deleteAssignment };
