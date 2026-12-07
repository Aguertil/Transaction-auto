import test from 'node:test';
import assert from 'node:assert/strict';
import { scriptPrincipal } from '../src/components/version.js';

test('le script principal est repéré dans la page servie', () => {
  assert.equal(scriptPrincipal('<script type="module" crossorigin src="/assets/index-C8hGq5i_.js"></script>'), '/assets/index-C8hGq5i_.js');
  assert.equal(scriptPrincipal('<html></html>'), null);
});
