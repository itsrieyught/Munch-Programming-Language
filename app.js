import { compileMips, traceMunch } from "./munch-interpreter.mjs";

const editor = document.querySelector("#source-editor");
const output = document.querySelector("#program-output");
const flow = document.querySelector("#program-flow");
const mips = document.querySelector("#program-mips");
const hex = document.querySelector("#program-hex");
const inspection = document.querySelector("#program-inspection");
const lineNumbers = document.querySelector("#line-numbers");
const runStatus = document.querySelector("#run-status");
const fileStatus = document.querySelector("#file-status");
const sampleSelect = document.querySelector("#sample-select");
const fileInput = document.querySelector("#file-input");

let currentFilename = "untitled.mch";
let currentFileHandle = null;
let useFileInputForOpen = false;
let isDirty = false;
let activeResultMode = "output";

function updateLineNumbers() {
  const lineCount = editor.value.split("\n").length;
  lineNumbers.textContent = Array.from({ length: lineCount }, (_, index) => index + 1).join("\n");
  lineNumbers.scrollTop = editor.scrollTop;
}

function updateFileStatus(message) {
  fileStatus.textContent = `${currentFilename}${isDirty ? " *" : ""} — ${message}`;
}

function setOutput(text, status, isError = false) {
  output.textContent = text;
  output.classList.toggle("is-error", isError);
  runStatus.textContent = status;
  runStatus.classList.toggle("is-error", isError);
  runStatus.classList.toggle("is-success", !isError && status !== "IDLE");
}

function setResultMode(mode) {
  activeResultMode = mode;
  for (const tab of document.querySelectorAll(".result-tab")) {
    const isActive = tab.dataset.resultMode === mode;
    tab.classList.toggle("is-active", isActive);
    tab.setAttribute("aria-selected", String(isActive));
  }
  const panels = { output, flow, mips, hex, inspection };
  for (const [panelMode, panel] of Object.entries(panels)) {
    panel.hidden = panelMode !== mode;
    panel.setAttribute("aria-labelledby", `result-tab-${panelMode}`);
  }
}

function renderFlow(result) {
  flow.replaceChildren();
  if (!result) {
    const empty = document.createElement("p");
    empty.className = "flow-empty";
    empty.textContent = "Run a program to see its statement flow.";
    flow.append(empty);
    return;
  }

  const note = document.createElement("p");
  note.className = "flow-note";
  note.textContent = result.exitCode === 0
    ? `${result.steps.length} statement${result.steps.length === 1 ? "" : "s"} executed in order.`
    : "This flow is partial. Check Output for the program error.";
  flow.append(note);

  const diagram = document.createElement("div");
  diagram.className = "flow-diagram";

  const start = document.createElement("div");
  start.className = "flow-terminal";
  start.textContent = "hungry eat";
  diagram.append(start);

  for (const step of result.steps) {
    const arrow = document.createElement("div");
    arrow.className = "flow-arrow";
    arrow.setAttribute("aria-hidden", "true");
    diagram.append(arrow);

    const card = document.createElement("article");
    card.className = `flow-step${step.kind === "print" ? " flow-step-print" : ""}`;

    const line = document.createElement("span");
    line.className = "flow-line";
    line.textContent = `Line ${step.line}`;

    const content = document.createElement("div");
    const label = document.createElement("code");
    label.className = "flow-label";
    label.textContent = step.label;

    const detail = document.createElement("span");
    detail.className = "flow-detail";
    if (step.kind === "print") {
      detail.textContent = `Prints: ${step.output}`;
    } else if (step.value === null) {
      detail.textContent = "Declared with no value yet.";
    } else {
      const value = step.valueType === "char" ? `"${step.value}"` : step.value;
      detail.textContent = `Value: ${value}`;
    }

    content.append(label, detail);
    card.append(line, content);
    diagram.append(card);
  }

  const endArrow = document.createElement("div");
  endArrow.className = "flow-arrow";
  endArrow.setAttribute("aria-hidden", "true");
  diagram.append(endArrow);

  const end = document.createElement("div");
  end.className = "flow-terminal";
  end.textContent = "full";
  diagram.append(end);
  flow.append(diagram);
}

function renderInspection(result) {
  inspection.replaceChildren();
  if (!result) {
    const empty = document.createElement("p");
    empty.className = "flow-empty";
    empty.textContent = "Run a program to inspect its tokens and symbols.";
    inspection.append(empty);
    return;
  }

  function addTable(title, headers, rows, emptyMessage) {
    const heading = document.createElement("h3");
    heading.className = "inspection-heading";
    heading.textContent = title;
    inspection.append(heading);

    if (!rows.length) {
      const empty = document.createElement("p");
      empty.className = "inspection-empty";
      empty.textContent = emptyMessage;
      inspection.append(empty);
      return;
    }

    const wrapper = document.createElement("div");
    wrapper.className = "inspection-table-wrap";
    const table = document.createElement("table");
    const head = document.createElement("thead");
    const headerRow = document.createElement("tr");
    for (const label of headers) {
      const cell = document.createElement("th");
      cell.scope = "col";
      cell.textContent = label;
      headerRow.append(cell);
    }
    head.append(headerRow);
    table.append(head);

    const body = document.createElement("tbody");
    for (const row of rows) {
      const tableRow = document.createElement("tr");
      for (const value of row) {
        const cell = document.createElement("td");
        cell.textContent = value;
        tableRow.append(cell);
      }
      body.append(tableRow);
    }
    table.append(body);
    wrapper.append(table);
    inspection.append(wrapper);
  }

  addTable(
    "Tokens",
    ["#", "Line", "Category", "Lexeme"],
    result.tokens.map((token, index) => [
      String(index + 1),
      String(token.line),
      token.category,
      token.lexeme,
    ]),
    "No tokens were available.",
  );
  addTable(
    "Symbol table",
    ["Name", "Type", "Declared", "Value"],
    result.symbols.map((symbol) => [
      symbol.name,
      symbol.type,
      `Line ${symbol.line}`,
      symbol.value === null
        ? "Not assigned"
        : symbol.type === "char"
          ? `"${symbol.value}"`
          : symbol.value,
    ]),
    "No variables declared.",
  );
}

function resetAnalysisViews() {
  renderFlow(null);
  renderInspection(null);
  mips.textContent = "Run a valid program to see its MIPS64 translation.";
  hex.textContent = "Run a valid program to see its binary and hex encoding.";
}

function runProgram() {
  const result = traceMunch(editor.value);
  const text = result.stdout + result.stderr;
  const hasError = result.exitCode !== 0;
  const translation = compileMips(editor.value);
  setOutput(text || "Program finished with no output.", hasError ? "ERROR" : "FINISHED", hasError);
  renderFlow(result);
  renderInspection(result);
  mips.textContent = translation.exitCode === 0 ? translation.assembly : translation.stderr;
  hex.textContent = translation.exitCode === 0 ? translation.binaryHex : translation.stderr;
}

function confirmDiscard() {
  return !isDirty || window.confirm("Discard your unsaved changes?");
}

function setEditorContents(source, filename, fileHandle, status) {
  editor.value = source;
  currentFilename = filename;
  currentFileHandle = fileHandle;
  isDirty = false;
  sampleSelect.value = "";
  updateLineNumbers();
  updateFileStatus(status);
}

function showFileError(action, error) {
  setOutput(`Could not ${action} file: ${error.message}`, `${action.toUpperCase()} FAILED`, true);
}

async function saveToHandle(handle) {
  if (typeof handle.queryPermission === "function") {
    let permission = await handle.queryPermission({ mode: "readwrite" });
    if (permission !== "granted" && typeof handle.requestPermission === "function") {
      permission = await handle.requestPermission({ mode: "readwrite" });
    }
    if (permission !== "granted") throw new Error("Write permission was not granted.");
  }

  const writable = await handle.createWritable();
  await writable.write(editor.value);
  await writable.close();
  currentFileHandle = handle;
  currentFilename = handle.name;
  isDirty = false;
  updateFileStatus("Saved");
}

function downloadProgram(filename = currentFilename) {
  const downloadName = filename.endsWith(".mch") ? filename : `${filename}.mch`;
  const blob = new Blob([editor.value], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = downloadName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  currentFilename = downloadName;
  isDirty = false;
  updateFileStatus("Downloaded (direct save unavailable)");
}

function downloadAfterSaveError(handle, error) {
  const filename = handle ? handle.name : currentFilename;
  downloadProgram(filename);
  setOutput(
    `Direct save was blocked; downloaded ${currentFilename} instead.\n${error.message}`,
    "DOWNLOADED COPY",
  );
}

editor.addEventListener("input", () => {
  isDirty = true;
  updateFileStatus("Unsaved changes");
  updateLineNumbers();
});

editor.addEventListener("scroll", () => {
  lineNumbers.scrollTop = editor.scrollTop;
});

editor.addEventListener("keydown", (event) => {
  if (event.key === "Tab") {
    event.preventDefault();
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    editor.setRangeText("  ", start, end, "end");
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    return;
  }
  if (event.key === "Enter") {
    const lineStart = editor.value.lastIndexOf("\n", editor.selectionStart - 1) + 1;
    const line = editor.value.slice(lineStart, editor.selectionStart);
    const indent = line.match(/^[ \t]*/)[0];
    const extraIndent = /^\s*(hungry|eat)\s*$/.test(line) ? "  " : "";
    if (indent || extraIndent) {
      event.preventDefault();
      const start = editor.selectionStart;
      const end = editor.selectionEnd;
      editor.setRangeText(`\n${indent}${extraIndent}`, start, end, "end");
      editor.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }
});

document.querySelector("#run-button").addEventListener("click", () => {
  runProgram();
});

document.querySelector("#clear-output").addEventListener("click", () => {
  setOutput("", "IDLE");
  resetAnalysisViews();
  setResultMode("output");
});

for (const tab of document.querySelectorAll(".result-tab")) {
  tab.addEventListener("click", () => setResultMode(tab.dataset.resultMode));
}

document.querySelector("#new-button").addEventListener("click", () => {
  if (!confirmDiscard()) return;
  editor.value = "";
  currentFilename = "untitled.mch";
  currentFileHandle = null;
  isDirty = false;
  sampleSelect.value = "";
  updateLineNumbers();
  updateFileStatus("New program");
  setOutput("Ready when you are. Run a program to see its output here.", "IDLE");
  resetAnalysisViews();
  setResultMode("output");
  editor.focus();
});

document.querySelector("#open-button").addEventListener("click", async () => {
  if (!confirmDiscard()) return;
  if (useFileInputForOpen || typeof window.showOpenFilePicker !== "function") {
    fileInput.click();
    return;
  }

  try {
    const [handle] = await window.showOpenFilePicker({
      multiple: false,
      types: [{ description: "Munch programs", accept: { "text/plain": [".mch"] } }],
    });
    const file = await handle.getFile();
    setEditorContents(await file.text(), handle.name, handle, "Opened");
  } catch (error) {
    if (error.name === "AbortError") return;
    useFileInputForOpen = true;
    setOutput(
      `Direct file access was blocked. If no file chooser opened, click Open again to use the standard picker.\n${error.message}`,
      "OPEN FALLBACK",
    );
    fileInput.click();
  }
});

fileInput.addEventListener("change", async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  try {
    const filename = file.name.endsWith(".mch") ? file.name : `${file.name}.mch`;
    setEditorContents(await file.text(), filename, null, "Opened");
    sampleSelect.value = "";
  } catch (error) {
    showFileError("open", error);
  } finally {
    fileInput.value = "";
  }
});

document.querySelector("#save-button").addEventListener("click", async () => {
  let handle = currentFileHandle;
  if (!handle && typeof window.showSaveFilePicker === "function") {
    try {
      handle = await window.showSaveFilePicker({
        suggestedName: currentFilename.endsWith(".mch") ? currentFilename : `${currentFilename}.mch`,
        types: [{ description: "Munch programs", accept: { "text/plain": [".mch"] } }],
      });
    } catch (error) {
      if (error.name === "AbortError") return;
      downloadAfterSaveError(null, error);
      return;
    }
  }

  if (!handle) {
    downloadProgram();
    setOutput(
      `This browser cannot save directly; downloaded ${currentFilename} instead.`,
      "DOWNLOADED COPY",
    );
    return;
  }

  try {
    await saveToHandle(handle);
  } catch (error) {
    downloadAfterSaveError(handle, error);
  }
});

async function loadSample(filename, runAfterLoad = false) {
  try {
    const response = await fetch(`./samples/${encodeURIComponent(filename)}`);
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    setEditorContents(await response.text(), filename, null, "Example loaded");
    sampleSelect.value = filename;
    if (runAfterLoad) runProgram();
  } catch (error) {
    setOutput(`Could not load sample: ${error.message}`, "LOAD FAILED", true);
  }
}

sampleSelect.addEventListener("change", async () => {
  if (!sampleSelect.value) return;
  if (!confirmDiscard()) {
    sampleSelect.value = "";
    return;
  }
  await loadSample(sampleSelect.value);
});

editor.value = "";
updateLineNumbers();
sampleSelect.value = "example.mch";
loadSample("example.mch", true);
