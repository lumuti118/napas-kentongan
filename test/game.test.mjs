import test from 'node:test'; import assert from 'node:assert';
import {breathPhase, strikeCount, score} from '../src/game.mjs';
test('phases',()=>{assert.equal(breathPhase(6),'slow-deep');assert.equal(breathPhase(12),'calm');assert.equal(breathPhase(20),'fast');assert.equal(breathPhase(0),'waiting')});
test('strikes count onsets only',()=>{assert.equal(strikeCount([6,11,12,7,11]),2)});
test('score calm ratio',()=>{assert.equal(score([12,12,20]).calmRatio,2/3)});
import {extractBreathing} from '../src/presage.mjs';
test('extract breathing samples',()=>{assert.deepEqual(extractBreathing({breathing:{rate:[{value:12,timestamp:1},{value:0}]}}),[{kind:'breathing',rate:12,t:1,unit:'breaths/min'}]);assert.deepEqual(extractBreathing({}),[])});
