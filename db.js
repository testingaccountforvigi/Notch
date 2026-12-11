
'use strict';

const neo4j = require('neo4j-driver');

let driver = null;
let database;
let initPromise = null;

function resolveUri() {
  if (process.env.NEO4J_URI) {
    return process.env.NEO4J_URI.trim();
  }

  const id = (process.env.NEO4J_INSTANCE_ID || '').trim();

  return id ? `neo4j+s://${id}.databases.neo4j.io` : '';
}

async function executeWithDriver(connection, query, params = {}, write = false) {
  const sessionOptions = {
    defaultAccessMode: write ? neo4j.session.WRITE : neo4j.session.READ
  };

  if (database) {
    sessionOptions.database = database;
  }

  const session = connection.session(sessionOptions);

  try {
    const result = await session.run(query, params);
    return result.records;
  } finally {
    await session.close();
  }
}

function init() {
  if (driver) return Promise.resolve();

  if (initPromise) return initPromise;

  initPromise = (async () => {
    const uri = resolveUri();
    const user = (process.env.NEO4J_USERNAME || 'neo4j').trim();
    const pass = process.env.NEO4J_PASSWORD || '';

    if (!uri || !pass) {
      throw new Error(
        'Neo4j configuration missing. Check NEO4J_URI and NEO4J_PASSWORD.'
      );
    }

    database = (process.env.NEO4J_DATABASE || '').trim() || undefined;

    const connection = neo4j.driver(
      uri,
      neo4j.auth.basic(user, pass),
      { disableLosslessIntegers: true }
    );

    try {
      await connection.verifyConnectivity();

      await executeWithDriver(
        connection,
        'CREATE CONSTRAINT user_email IF NOT EXISTS FOR (u:User) REQUIRE u.email IS UNIQUE',
        {},
        true
      );

      driver = connection;

      console.log('Neo4j connection initialized successfully.');
    } catch (error) {
      await connection.close().catch(() => {});
      throw error;
    }
  })().catch((error) => {
    initPromise = null;
    throw error;
  });

  return initPromise;
}

async function run(query, params = {}, write = false) {
  await init();

  return executeWithDriver(driver, query, params, write);
}

const asg = (n) => ({
  id: n.id,
  name: n.name,
  due: n.due
});

async function createUser({ id, name, email, password }) {
  try {
    await run(
      `CREATE (u:User {
        id: $id,
        name: $name,
        email: $email,
        password: $password,
        createdAt: datetime()
      })`,
      { id, name, email, password },
      true
    );
  } catch (e) {
    if (
      e.code === 'Neo.ClientError.Schema.ConstraintValidationFailed' ||
      e.code === 'Neo.ClientError.Schema.ConstraintVerificationFailed'
    ) {
      const err = new Error('EMAIL_TAKEN');
      err.code = 'EMAIL_TAKEN';
      throw err;
    }

    throw e;
  }

  return { id, name, email };
}

async function findUserByEmail(email) {
  const r = await run(
    'MATCH (u:User {email: $email}) RETURN u',
    { email }
  );

  return r.length ? r[0].get('u').properties : null;
}

async function listAssignments(userId) {
  const r = await run(
    `MATCH (:User {id: $userId})-[:HAS_ASSIGNMENT]->(a:Assignment)
     RETURN a ORDER BY a.due, a.name`,
    { userId }
  );

  return r.map((x) => asg(x.get('a').properties));
}

async function addAssignment(userId, { id, name, due }) {
  const r = await run(
    `MATCH (u:User {id: $userId})
     CREATE (u)-[:HAS_ASSIGNMENT]->(
       a:Assignment {
         id: $id,
         name: $name,
         due: $due,
         createdAt: datetime()
       }
     )
     RETURN a`,
    { userId, id, name, due },
    true
  );

  return r.length ? asg(r[0].get('a').properties) : null;
}

async function updateAssignment(userId, id, { name, due }) {
  const r = await run(
    `MATCH (:User {id: $userId})-[:HAS_ASSIGNMENT]->(a:Assignment {id: $id})
     SET a.name = $name, a.due = $due
     RETURN a`,
    { userId, id, name, due },
    true
  );

  return r.length ? asg(r[0].get('a').properties) : null;
}

async function deleteAssignment(userId, id) {
  const r = await run(
    `MATCH (:User {id: $userId})-[:HAS_ASSIGNMENT]->(a:Assignment {id: $id})
     WITH a, a.id AS aid
     DETACH DELETE a
     RETURN count(aid) AS n`,
    { userId, id },
    true
  );

  return r[0].get('n') > 0;
}

module.exports = {
  init,
  createUser,
  findUserByEmail,
  listAssignments,
  addAssignment,
  updateAssignment,
  deleteAssignment
};
