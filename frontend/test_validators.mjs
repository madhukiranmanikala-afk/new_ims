/* Unit tests for frontend/js/validators.js */
import { vName, sanitizeName, vMobile, vEmail, vAddress, isEmail } from './js/validators.js';

let fails = 0;
const check = (cond, label, extra = '') => { cond ? console.log('PASS  ' + label) : (fails++, console.log('FAIL  ' + label + (extra ? ' -> ' + extra : ''))); };

// Sanitization (spec #8)
check(sanitizeName('Madhu123') === 'Madhu', "sanitizeName('Madhu123') -> 'Madhu'");
check(sanitizeName('123Madhu') === 'Madhu', "sanitizeName('123Madhu') -> 'Madhu'");
check(sanitizeName('Madhu@123') === 'Madhu', "sanitizeName('Madhu@123') -> 'Madhu'");
check(sanitizeName('123456') === '', "sanitizeName('123456') -> ''");
check(sanitizeName('  Anne-Marie  ') === '  Anne-Marie  ', 'sanitizeName leaves spaces alone');
check(sanitizeName('A & B, C') === 'A  B C', 'sanitizeName strips & and commas');

// Name validation (spec #9 regex: /^[A-Za-z]+(?:[ '-][A-Za-z]+)*$/)
check(vName('123456') !== null, "vName('123456') rejects");
check(vName('Madhu123') !== null, "vName('Madhu123') rejects (numbers)");
check(vName('Madhu Kiran') === null, "vName('Madhu Kiran') accepts");
check(vName('Anne-Marie') === null, "vName('Anne-Marie') accepts");
check(vName("O'Neil") === null, "vName(\"O'Neil\") accepts");
check(vName('') !== null, 'vName(empty) rejects');
check(vName('123Madhu') !== null, "vName('123Madhu') rejects");

// Existing behaviors (mobile/email/address) unchanged
check(vMobile('9876543210') === null, 'vMobile 10-digit starting 9 accepts');
check(vMobile('1234567890') !== null, 'vMobile first digit 1 rejects');
check(vMobile('abcdefghij') !== null, 'vMobile letters reject');
check(vEmail('') === null && vEmail('abc@gmail') !== null && vEmail('abc@gmail.com') === null, 'vEmail optional/invalid');
check(vAddress('H.No 12-3, Hyderabad') === null && vAddress('Hyderabad') === null, 'vAddress accepts');
check(vAddress('123456789') !== null, 'vAddress no letters rejects');
check(isEmail('a@b.co') && !isEmail('abc@gmail'), 'isEmail sanity');

console.log(`\n==== validators: fails=${fails} ====`);
process.exitCode = fails ? 1 : 0;
