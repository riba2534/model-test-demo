import {test} from 'node:test'
import assert from 'node:assert/strict'
import {total} from './cart.js'

test('two items', () => assert.equal(total([8, 12]), 20))
test('empty cart', () => assert.equal(total([]), 0))
