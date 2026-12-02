import assert from "node:assert/strict";
import { scriptStatementSpans, scriptStatements, shiftSqlMarks, splitSql, statementAt } from "../lib/database/sql.js";

const file = [
  "INSERT INTO SYS_CONFIG (ID) VALUES ('already-there');",
  "",
  "UPDATE SYS_MSG_TEMPLATE SET CONTENT = '评审' WHERE ID = '1';",
  "",
  "UPDATE SYS_MSG_TEMPLATE SET CONTENT = '评估' WHERE ID = '2';",
  "",
  "UPDATE SYS_MENU SET MENU_NAME = '评估结果解密' WHERE ID = '3';",
].join("\n");

const second = "UPDATE SYS_MSG_TEMPLATE SET CONTENT = '评审' WHERE ID = '1'";
const atSecond = file.indexOf("UPDATE SYS_MSG_TEMPLATE SET CONTENT = '评审'");

assert.deepEqual(
  scriptStatements(file, atSecond + 10, atSecond + 10, "oracle"),
  [second],
  "caret inside the second statement runs only that statement",
);

const selFrom = file.indexOf(second);
const selTo = selFrom + second.length;
assert.deepEqual(
  scriptStatements(file, selFrom, selTo, "oracle"),
  [second],
  "a selection runs only the selected text",
);

assert.equal(scriptStatements(file, undefined, undefined, "oracle").length, 4);

const semi = file.indexOf(";");
assert.equal(
  statementAt(file, semi + 1, "oracle").text,
  "INSERT INTO SYS_CONFIG (ID) VALUES ('already-there')",
  "caret just after ; stays on the statement above",
);

const quoted = "UPDATE t SET CONTENT = 'a;b' WHERE ID = '1';\nSELECT 2 FROM DUAL";
assert.deepEqual(splitSql(quoted, "oracle"), ["UPDATE t SET CONTENT = 'a;b' WHERE ID = '1'", "SELECT 2 FROM DUAL"]);

const headed = "-- @dsh-connection 621305f2-fb98-408b-9cd3-c2c48b0052f1\n" + file;
const caret = headed.indexOf("UPDATE SYS_MSG_TEMPLATE SET CONTENT = '评审'") + 4;
assert.deepEqual(
  scriptStatements(headed, caret, caret, "oracle"),
  [second],
  "a leading connection header does not shift the caret onto the INSERT",
);

assert.equal(scriptStatements(headed, 0, headed.length, "oracle").length, 4);

const block = "begin\n  null;\nend;\nselect 2 from dual";
assert.deepEqual(splitSql(block, "oracle"), ["begin\n  null;\nend;", "select 2 from dual"]);
assert.equal(statementAt(block, block.indexOf("select"), "oracle").text, "select 2 from dual");

const gaps = "select 1;\nselect 2;\n\n\nselect 3";
const at = (offset) => statementAt(gaps, offset, "oracle").text;
assert.equal(at(0), "select 1");
assert.equal(at(9), "select 1", "right after ;");
assert.equal(at(20), "select 2", "end of the line after ;");
assert.equal(at(21), "select 3", "a blank line in between moves to the next statement");

const secondSpans = scriptStatementSpans(file, atSecond + 10, atSecond + 10, "oracle");
assert.equal(secondSpans.length, 1);
assert.equal(file.slice(secondSpans[0].from, secondSpans[0].to), second, "the span is the statement in the editor buffer");

const headedSpans = scriptStatementSpans(headed, caret, caret, "oracle");
assert.equal(headedSpans.length, 1);
assert.equal(headed.slice(headedSpans[0].from, headedSpans[0].to), second, "header length is added back onto the span");

const allSpans = scriptStatementSpans(file, undefined, undefined, "oracle");
assert.equal(allSpans.length, 4);
assert.equal(file.slice(allSpans[1].from, allSpans[1].to), second);

const mark = { from: secondSpans[0].from, to: secondSpans[0].to, ok: true, message: "ok" };
const later = { from: file.indexOf("UPDATE SYS_MENU"), to: file.indexOf("UPDATE SYS_MENU") + 10, ok: true, message: "later" };
assert.deepEqual(shiftSqlMarks([mark, later], file, file), [mark, later]);
const edited = file.slice(0, mark.from + 4) + "X" + file.slice(mark.from + 4);
const shifted = shiftSqlMarks([mark, later], file, edited);
assert.equal(shifted.length, 1, "an edit inside a statement drops its mark");
assert.equal(shifted[0].message, "later");
assert.equal(shifted[0].from, later.from + 1);
const before = file.slice(0, 2) + "Z" + file.slice(2);
const both = shiftSqlMarks([mark, later], file, before);
assert.equal(both[0].from, mark.from + 1);
assert.equal(both[1].from, later.from + 1);

console.log("sql-statements ok");
