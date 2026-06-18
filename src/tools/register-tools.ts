import { registerDatabaseTools } from "./database-tools";
import { registerAnalyticsTools } from "./analytics-tools";

export function registerAllTools(server, env, props) {
  registerDatabaseTools(server, env, props);
  registerAnalyticsTools(server, env);
}
