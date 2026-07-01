const fs = require('fs');
const path = require('path');

const swaggerPath = path.join(__dirname, 'swagger.json');
const swagger = JSON.parse(fs.readFileSync(swaggerPath, 'utf8'));

// Define how to map a route to a module name
const getModuleName = (route) => {
  if (route.startsWith('/api/v1/auth')) return 'auth';
  if (route.startsWith('/api/v1/family')) return 'family';
  if (route.startsWith('/api/v1/chores')) return 'chore';
  if (route.startsWith('/api/v1/shop')) return 'shop';
  if (route.startsWith('/api/v1/gamification')) return 'gamification';
  if (route.startsWith('/ledger')) return 'ledger';
  if (route.startsWith('/api/v1/ledger')) return 'ledger';
  return 'other';
};

const modules = {};

// Group paths by module
for (const [route, pathItem] of Object.entries(swagger.paths)) {
  const mod = getModuleName(route);
  if (!modules[mod]) {
    modules[mod] = {};
  }
  modules[mod][route] = pathItem;
}

// Helper to recursively find all $ref schemas
const getUsedSchemas = (obj, used = new Set()) => {
  if (!obj) return used;
  if (typeof obj === 'object') {
    if (obj.$ref && obj.$ref.startsWith('#/components/schemas/')) {
      const schemaName = obj.$ref.split('/').pop();
      if (!used.has(schemaName)) {
        used.add(schemaName);
        if (swagger.components && swagger.components.schemas && swagger.components.schemas[schemaName]) {
          getUsedSchemas(swagger.components.schemas[schemaName], used);
        }
      }
    }
    for (const key in obj) {
      getUsedSchemas(obj[key], used);
    }
  }
  return used;
};

// Write out a swagger file for each module
for (const [mod, paths] of Object.entries(modules)) {
  const usedSchemasSet = getUsedSchemas(paths);
  const filteredSchemas = {};
  for (const schemaName of usedSchemasSet) {
    if (swagger.components && swagger.components.schemas && swagger.components.schemas[schemaName]) {
      filteredSchemas[schemaName] = swagger.components.schemas[schemaName];
    }
  }

  const modSwagger = {
    ...swagger,
    info: {
      ...swagger.info,
      title: `${swagger.info.title} - ${mod.charAt(0).toUpperCase() + mod.slice(1)} Module`
    },
    paths: paths,
    components: {
      ...(swagger.components || {}),
      schemas: filteredSchemas
    }
  };

  const outPath = path.join(__dirname, `${mod}.json`);
  fs.writeFileSync(outPath, JSON.stringify(modSwagger, null, 2));
  console.log(`Generated ${mod}.json with ${Object.keys(paths).length} routes and ${Object.keys(filteredSchemas).length} schemas.`);
}
