// Generates the staging and production SQL from the template (so both namespaces are always identical).
import { readFileSync, writeFileSync } from 'node:fs';
const targets = { staging: { S: 'belgica_stg', P: 'bcs' }, production: { S: 'belgica_v2', P: 'bca' } };
for (const [name, v] of Object.entries(targets)) {
  for (const [tpl, out] of [['supabase/templates/0003_analytics_accounts.sql.tpl', `supabase/migrations/0003_${name}.sql`], ['supabase/rollback/0003_rollback.sql.tpl', `supabase/rollback/0003_${name}_rollback.sql`]]) {
    writeFileSync(out, readFileSync(tpl, 'utf8').replaceAll('{S}', v.S).replaceAll('{P}', v.P));
  }
}
