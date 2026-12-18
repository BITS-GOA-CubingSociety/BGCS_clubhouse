import { asClubhouseDatabase, hostedDatabaseClient } from '../server/libsql.mjs';
import { createVercelHandler } from '../server/vercel-handler.mjs';

let database;
const fetch = createVercelHandler(process.env, () => {
  database ??= asClubhouseDatabase(hostedDatabaseClient(process.env));
  return database;
});

export default { fetch };
