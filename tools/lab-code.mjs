// Prints the hash of a code for data/lab.json ("codes": [{ "hash": … }]).
//   node tools/lab-code.mjs SVETLO
import { hashCode, normCode } from '../core/lab.js';
for (const c of process.argv.slice(2)) console.log(`${normCode(c)} -> "hash": "${hashCode(c)}"`);
