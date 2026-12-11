# Notch

A deadline tracker for students. The interface is plain HTML, CSS and JS (`public/index.html`). One small Node server (`server.js`) saves users and assignments in Neo4j. There is no encryption or security layer: passwords are stored as plain text.

## Run it

1. Install Node 18 or newer, then run `npm install` in this folder.
2. Copy `.env.example` to `.env` and fill in `NEO4J_INSTANCE_ID` and `NEO4J_PASSWORD` (and `NEO4J_USERNAME` if yours is not `neo4j`).
3. Run `npm start` and open http://localhost:3000.

## See the data in Neo4j

```cypher
MATCH (u:User) RETURN u;
MATCH (u:User)-[r:HAS_ASSIGNMENT]->(a:Assignment) RETURN u, r, a;
```

## Data model

```
(:User {id, name, email, password, createdAt}) -[:HAS_ASSIGNMENT]-> (:Assignment {id, name, due, createdAt})
```

## Demo mode

If the server is not running (for example, you open `public/index.html` straight from disk), the page keeps everything in the browser and the top bar says "Demo mode". With the server up it says "Neo4j connected".

## Files

- `server.js`: the routes
- `db.js`: every Cypher query
- `public/index.html`: the whole interface
