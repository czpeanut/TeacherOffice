#!/usr/bin/env node
import { CURRENT_SCHEMA_VERSION } from '@lectern/model';

const args = process.argv.slice(2);

if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
  console.log(`lectern CLI (schema v${CURRENT_SCHEMA_VERSION})`);
  console.log('Usage:');
  console.log('  lectern export <project> --edition student|teacher|answer-sheet --layout handout|exam|booklet  (P2)');
  console.log('  lectern import <file>                                                                        (P6)');
  process.exit(0);
}

console.log(`Command "${args[0]}" will be implemented in P2/P6.`);
