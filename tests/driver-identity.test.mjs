import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=await readFile(new URL('../lib/auth/identity.ts',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext}});
const {driverIdentity}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
test('only active verified Driver identities can establish Driver context',()=>{
  for(const role of ['CUSTOMER','STAFF','ADMIN'])assert.equal(driverIdentity({user:{id:'test',profile:{role,accountStatus:'ACTIVE'}}}),null);
  assert.equal(driverIdentity({user:{id:'test',isDriver:true,profile:{role:'STAFF',accountStatus:'INACTIVE'}}}),null);
  assert.equal(driverIdentity({user:{id:'test',profile:{role:'DRIVER',accountStatus:'ACTIVE'}}}).id,'test');
  assert.equal(driverIdentity({user:{id:'test',isDriver:true,profile:{role:'STAFF',accountStatus:'ACTIVE'}}}).id,'test');
  for(const value of [null,{},[],{user:{id:'test'}}])assert.equal(driverIdentity(value),null);
});