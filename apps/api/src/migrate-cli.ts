import { migrate } from "./migrate.js";

const url = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error("Set MIGRATION_DATABASE_URL or DATABASE_URL");
  process.exit(1);
}
await migrate(url);
console.log("migrations up to date");
