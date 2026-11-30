// Lets `node --test` load the app's TypeScript modules as Metro does: an import
// without an extension ("../api/client") finds the .ts file. Only modules with
// no React Native imports can run under Node: the unit tests import those.
import { register } from "node:module";

register("./resolve-ts.mjs", import.meta.url);
