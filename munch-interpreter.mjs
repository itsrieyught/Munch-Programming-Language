const keywords = new Map([
  ["hungry", "HUNGRY"],
  ["eat", "EAT"],
  ["full", "FULL"],
  ["bite", "BITE"],
  ["digest", "DIGEST"],
  ["burp", "BURP"],
  ["int", "INT"],
  ["char", "CHAR"],
]);

class MunchFault extends Error {
  constructor(message, line, fatal = false) {
    super(message);
    this.line = line;
    this.fatal = fatal;
  }
}

class Lexer {
  constructor(source) {
    this.source = source;
    this.position = 0;
    this.line = 1;
    this.tokens = [];
  }

  createToken(type, value, line) {
    const token = { type, value, line };
    this.tokens.push(token);
    return token;
  }

  next() {
    while (this.position < this.source.length && /\s/.test(this.source[this.position])) {
      if (this.source[this.position] === "\n") this.line += 1;
      this.position += 1;
    }

    const line = this.line;
    if (this.position >= this.source.length) {
      return this.createToken("EOF", "", line);
    }

    const start = this.position;
    const character = this.source[this.position];

    if (/[A-Za-z]/.test(character)) {
      this.position += 1;
      while (this.position < this.source.length && /[A-Za-z0-9]/.test(this.source[this.position])) {
        this.position += 1;
      }
      const value = this.source.slice(start, this.position);
      return this.createToken(keywords.get(value) ?? "ID", value, line);
    }

    if (/[0-9]/.test(character)) {
      this.position += 1;
      while (this.position < this.source.length && /[0-9]/.test(this.source[this.position])) {
        this.position += 1;
      }
      return this.createToken("INTEGER", BigInt(this.source.slice(start, this.position)), line);
    }

    if (character === '"') {
      const newline = this.source.indexOf("\n", start);
      const end = this.source.indexOf('"', start + 1);
      if (end < 0 || (newline >= 0 && newline < end)) {
        throw new MunchFault("Missing closing quote", line, true);
      }
      const value = this.source.slice(start + 1, end);
      if (!/^[A-Za-z0-9 !?.,:=\-&_]*$/.test(value)) {
        throw new MunchFault("Invalid Character in text", line, true);
      }
      this.position = end + 1;
      return this.createToken("TEXT", value, line);
    }

    if ("-+*/=().,".includes(character)) {
      this.position += 1;
      return this.createToken(character, character, line);
    }

    this.position += 1;
    throw new MunchFault("Invalid Character", line, true);
  }
}

class Parser {
  constructor(source) {
    this.lexer = new Lexer(source);
    this.current = this.lexer.next();
    this.variables = new Map();
    this.statements = [];
    this.stdout = [];
    this.stderr = [];
    this.stopped = false;
    this.printGroup = 0;
  }

  parse() {
    this.expect("HUNGRY");
    this.expect("EAT");

    while (this.current.type !== "FULL" && this.current.type !== "EOF") {
      this.parseStatement();
    }

    this.expect("FULL");
    if (this.current.type !== "EOF") this.syntaxError();

    return {
      stdout: this.stdout.join(""),
      stderr: this.stderr.join(""),
      exitCode: this.stderr.length ? 1 : 0,
    };
  }

  parseStatement() {
    switch (this.current.type) {
      case "BITE":
        this.parseDeclaration();
        return;
      case "DIGEST":
        this.parseAssignment();
        return;
      case "BURP":
        this.parsePrint();
        return;
      default:
        this.syntaxError();
    }
  }

  parseDeclaration() {
    const line = this.current.line;
    this.advance();
    const type = this.current.type;
    if (type !== "INT" && type !== "CHAR") this.syntaxError();
    this.advance();
    const name = this.expect("ID").value;
    let value = null;
    if (this.current.type === "=") {
      this.advance();
      value = type === "CHAR" ? this.parseText() : this.parseExpression();
    }
    this.expect(".");
    if (this.stopped) return;
    if (this.variables.has(name)) {
      this.semanticError("variable already declared", name, line);
      return;
    }
    const variable = { type: type === "INT" ? "int" : "char", assigned: false, value: null, line };
    this.variables.set(name, variable);
    if (value && this.store(variable, value, name, line)) variable.assigned = true;
    this.statements.push({ kind: "d", name, value, line, type: variable.type });
  }

  parseAssignment() {
    const line = this.current.line;
    this.advance();
    const name = this.expect("ID").value;
    this.expect("=");
    const value = this.current.type === "TEXT" ? this.parseText() : this.parseExpression();
    this.expect(".");
    if (this.stopped) return;

    const variable = this.variables.get(name);
    if (!variable) {
      this.semanticError("assigning to undeclared variable", name, line);
      return;
    }
    if (this.store(variable, value, name, line)) variable.assigned = true;
    this.statements.push({ kind: "a", name, value, line, type: variable.type });
  }

  parsePrint() {
    const line = this.current.line;
    const group = this.printGroup;
    this.printGroup += 1;
    this.advance();
    let printed = false;
    while (true) {
      const value = this.current.type === "TEXT" ? this.parseText() : this.parseExpression();
      if (!this.stopped && value.type !== "error") {
        this.stdout.push(String(value.value));
        this.statements.push({ kind: "p", value, line, group });
        printed = true;
      }
      if (this.current.type !== ",") break;
      this.advance();
    }
    this.expect(".");
    if (printed) this.stdout.push("\n");
  }

  parseText() {
    return { type: "char", value: this.expect("TEXT").value, kind: "t" };
  }

  parseExpression() {
    let left = this.parseTerm();
    while (this.current.type === "+" || this.current.type === "-") {
      const operator = this.current;
      this.advance();
      left = this.compute(left, operator.type, this.parseTerm(), operator.line);
    }
    return left;
  }

  parseTerm() {
    let left = this.parseFactor();
    while (this.current.type === "*" || this.current.type === "/") {
      const operator = this.current;
      this.advance();
      left = this.compute(left, operator.type, this.parseFactor(), operator.line);
    }
    return left;
  }

  parseFactor() {
    const token = this.current;
    if (token.type === "INTEGER") {
      this.advance();
      return { type: "int", value: token.value, kind: "n" };
    }
    if (token.type === "ID") {
      this.advance();
      const variable = this.variables.get(token.value);
      if (!variable) {
        this.semanticError("undeclared variable", token.value, token.line);
        return { type: "error", value: null };
      }
      if (!variable.assigned) {
        this.semanticError("variable has no value yet", token.value, token.line);
        return { type: "error", value: null };
      }
      return { type: variable.type, value: variable.value, kind: "v", name: token.value };
    }
    if (token.type === "(") {
      this.advance();
      const value = this.parseExpression();
      this.expect(")");
      return value;
    }
    this.syntaxError();
  }

  compute(left, operator, right, line) {
    if (left.type === "error" || right.type === "error") {
      return { type: "error", value: null };
    }
    if (left.type === "char" || right.type === "char") {
      this.semanticError("cannot use a char value with operator", operator, line);
      return { type: "error", value: null };
    }
    if (operator === "/" && right.value === 0n) {
      this.stderr.push(`\nERROR LINE ${line}: division by zero \n`);
      this.stopped = true;
      return { type: "error", value: null };
    }

    let value;
    switch (operator) {
      case "+":
        value = left.value + right.value;
        break;
      case "-":
        value = left.value - right.value;
        break;
      case "*":
        value = left.value * right.value;
        break;
      default:
        value = left.value / right.value;
    }
    return { type: "int", value, kind: operator, left, right };
  }

  store(variable, value, name, line) {
    if (value.type === "error") return false;
    if (value.type !== variable.type) {
      const message = value.type === "int"
        ? "cannot store a number in char variable"
        : "cannot store text in int variable";
      this.semanticError(message, name, line);
      return false;
    }
    variable.value = value.value;
    return true;
  }

  semanticError(message, name, line) {
    this.stderr.push(`\nERROR LINE ${line}: ${message} '${name}' \n`);
  }

  expect(type) {
    if (this.current.type !== type) this.syntaxError();
    const token = this.current;
    this.advance();
    return token;
  }

  advance() {
    this.current = this.lexer.next();
  }

  syntaxError() {
    const near = this.current.value === "" ? "end of input" : this.current.value;
    const detail = near === "end of input"
      ? ""
      : `near '${near}' (check for a missing '.' or 'full') `;
    throw new MunchFault(`syntax error ${detail}`, this.current.line, true);
  }
}

function parseProgram(source) {
  let parser;
  try {
    parser = new Parser(source);
    return { parser, result: parser.parse() };
  } catch (error) {
    if (!(error instanceof MunchFault)) throw error;
    return {
      parser,
      result: {
        stdout: parser ? parser.stdout.join("") : "",
        stderr: (parser ? parser.stderr.join("") : "") + `\nERROR LINE ${error.line}: ${error.message}\n`,
        exitCode: 1,
      },
    };
  }
}

export function runMunch(source) {
  return parseProgram(source).result;
}

export function traceMunch(source) {
  const { parser, result } = parseProgram(source);
  const steps = [];

  for (const statement of parser?.statements ?? []) {
    if (statement.kind === "p") {
      const output = String(statement.value.value);
      const previous = steps.at(-1);
      if (previous?.kind === "print" && previous.group === statement.group) {
        previous.output += output;
      } else {
        steps.push({
          kind: "print",
          group: statement.group,
          label: "burp",
          line: statement.line,
          output,
        });
      }
      continue;
    }

    steps.push({
      kind: statement.kind === "d" ? "declaration" : "assignment",
      label: statement.kind === "d"
        ? `bite ${statement.type} ${statement.name}`
        : `digest ${statement.name}`,
      line: statement.line,
      value: statement.value && statement.value.type !== "error"
        ? String(statement.value.value)
        : null,
      valueType: statement.value?.type ?? statement.type,
    });
  }

  const tokens = (parser?.lexer.tokens ?? [])
    .filter((token) => token.type !== "EOF")
    .map((token) => {
      const category = token.type === "ID"
        ? "Identifier"
        : token.type === "INTEGER"
          ? "Integer"
          : token.type === "TEXT"
            ? "Text"
            : token.type === "INT" || token.type === "CHAR"
              ? "Type"
              : ["+", "-", "*", "/", "="].includes(token.type)
                ? "Operator"
                : [".", ",", "(", ")"].includes(token.type)
                  ? "Punctuation"
                  : "Keyword";
      const lexeme = token.type === "TEXT"
        ? `"${token.value}"`
        : String(token.value);
      return { line: token.line, category, lexeme };
    });
  const symbols = [...(parser?.variables ?? [])].map(([name, variable]) => ({
    name,
    type: variable.type,
    line: variable.line,
    assigned: variable.assigned,
    value: variable.assigned ? String(variable.value) : null,
  }));

  return { ...result, steps, tokens, symbols };
}

class TranslationFault extends Error {}

function createMipsTranslation(statements) {
  const instructions = [];
  const variables = [];
  const texts = [];
  let temporaryCount = 0;
  let nextTextAddress = 0;

  function register(index) {
    const value = index < 14 ? index : index + 1;
    if (value > 31) throw new TranslationFault("not enough registers");
    return value;
  }

  function temporary() {
    temporaryCount += 1;
    return register(variables.length + temporaryCount);
  }

  function emit(word, assembly) {
    if (instructions.length >= 2000) throw new TranslationFault("too many instructions to translate");
    instructions.push({ word: word >>> 0, assembly });
  }

  function emitIType(opcode, rs, rt, immediate, assembly) {
    const word = ((opcode << 26) | (rs << 21) | (rt << 16) | (Number(immediate) & 0xffff)) >>> 0;
    emit(word, assembly);
  }

  function loadNumber(target, value) {
    if (value < 0n || value > 2147483647n) {
      throw new TranslationFault("number too big to translate");
    }

    if (value <= 32767n) {
      const immediate = Number(value);
      emitIType(25, 0, target, immediate, `DADDIU R${target}, R0, #${immediate}`);
    } else if (value <= 65535n) {
      const immediate = Number(value);
      emitIType(13, 0, target, immediate, `ORI R${target}, R0, #${immediate}`);
    } else {
      const high = Number(value / 65536n);
      const low = Number(value % 65536n);
      emitIType(15, 0, target, high, `LUI R${target}, #${high}`);
      emitIType(13, target, target, low, `ORI R${target}, R${target}, #${low}`);
    }
  }

  function loadText(target, text) {
    let textIndex = texts.findIndex((entry) => entry.value === text);
    if (textIndex === -1) {
      if (texts.length >= 256) throw new TranslationFault("too many text literals to translate");
      textIndex = texts.length;
      texts.push({ value: text, address: nextTextAddress });
      nextTextAddress += Math.ceil((text.length + 1) / 8) * 8;
    }
    const address = texts[textIndex].address;
    emitIType(25, 0, target, address, `DADDIU R${target}, R0, #${address}`);
  }

  function operation(operator, destination, left, right) {
    const mnemonic = operator === "+"
      ? "DADDU"
      : operator === "-"
        ? "DSUBU"
        : operator === "*"
          ? "DMUL"
          : "DDIV";
    const shift = operator === "+" || operator === "-" ? 0 : 2;
    const functionCode = operator === "+" ? 45 : operator === "-" ? 47 : operator === "*" ? 28 : 30;
    const word = ((left << 21) | (right << 16) | (destination << 11) | (shift << 6) | functionCode) >>> 0;
    emit(word, `${mnemonic} R${destination}, R${left}, R${right}`);
  }

  function variableIndex(name) {
    const index = variables.indexOf(name);
    if (index < 0) throw new TranslationFault(`unknown variable '${name}' in translation`);
    return index;
  }

  function valueRegister(value) {
    if (value.kind === "v") return register(variableIndex(value.name) + 1);
    if (value.kind === "n") {
      const target = temporary();
      loadNumber(target, value.value);
      return target;
    }
    if (value.kind === "t") {
      const target = temporary();
      loadText(target, value.value);
      return target;
    }

    const previousTemporaryCount = temporaryCount;
    const left = valueRegister(value.left);
    const right = valueRegister(value.right);
    temporaryCount = previousTemporaryCount;
    const target = temporary();
    operation(value.kind, target, left, right);
    return target;
  }

  function computeInto(value, destination) {
    if (value.kind === "n") {
      loadNumber(destination, value.value);
    } else if (value.kind === "t") {
      loadText(destination, value.value);
    } else if (value.kind === "v") {
      operation("+", destination, register(variableIndex(value.name) + 1), 0);
    } else {
      const previousTemporaryCount = temporaryCount;
      const left = valueRegister(value.left);
      const right = valueRegister(value.right);
      temporaryCount = previousTemporaryCount;
      operation(value.kind, destination, left, right);
    }
  }

  for (const statement of statements) {
    if (statement.kind === "d") {
      if (variables.length === 30) {
        throw new TranslationFault("too many variables to translate (limit is 30)");
      }
      variables.push(statement.name);
    }
  }
  nextTextAddress = variables.length * 8;

  for (const statement of statements) {
    temporaryCount = 0;
    if (statement.kind !== "p") {
      const index = variableIndex(statement.name);
      const destination = register(index + 1);
      if (statement.value) {
        computeInto(statement.value, destination);
      } else {
        operation("+", destination, 0, 0);
      }
      emitIType(63, 0, destination, 8 * index, `SD R${destination}, ${statement.name}(R0)`);
    } else if (statement.value.kind === "v") {
      const target = temporary();
      const index = variableIndex(statement.value.name);
      emitIType(55, 0, target, 8 * index, `LD R${target}, ${statement.value.name}(R0)`);
    } else {
      valueRegister(statement.value);
    }
  }

  let assembly = "\n.data\n";
  for (const name of variables) assembly += `\t${name}: .word 0\n`;
  for (let index = 0; index < texts.length; index += 1) {
    assembly += `\ts${index}: .asciiz "${texts[index].value}"\n`;
  }
  assembly += "\n.code\n";
  for (const instruction of instructions) assembly += `\t${instruction.assembly}\n`;

  let binaryHex = "\nINSTRUCTION              BINARY                                HEX\n";
  for (const { word, assembly: instruction } of instructions) {
    const isRegisterInstruction = (word >>> 26) === 0;
    const separators = isRegisterInstruction ? [26, 21, 16, 11, 6] : [26, 21, 16];
    let binary = "";
    for (let bit = 31; bit >= 0; bit -= 1) {
      binary += (word >>> bit) & 1;
      if (separators.includes(bit)) binary += " ";
    }
    const padding = isRegisterInstruction ? "" : "  ";
    binaryHex += `${instruction.padEnd(24, " ")} ${binary}${padding} 0x${word.toString(16).toUpperCase().padStart(8, "0")}\n`;
  }

  return { assembly, binaryHex };
}

export function compileMips(source) {
  const { parser, result } = parseProgram(source);
  if (result.exitCode !== 0) {
    return { assembly: "", binaryHex: "", stderr: result.stderr, exitCode: 1 };
  }

  try {
    const translation = createMipsTranslation(parser.statements);
    return { ...translation, stderr: "", exitCode: 0 };
  } catch (error) {
    if (!(error instanceof TranslationFault)) throw error;
    return {
      assembly: "",
      binaryHex: "",
      stderr: `\nERROR: ${error.message} \n`,
      exitCode: 1,
    };
  }
}
