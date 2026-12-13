MUNCH PROGRAMMING LANGUAGE - INTERPRETER
CSC112 Programming Languages - Final Project

FILES
  munch.l        Lexical analyzer (Flex)            - Phase 1
  munch.y        Parser + interpreter (Yacc/Bison)  - Phases 2 to 5
  build.bat      Build script for Windows
  build.sh       Build script for Linux/macOS
  samples\       Example Munch programs (.mch), including one per error type

BUILD
  Windows:  build.bat
  Manual:   bison -dy munch.y
            flex munch.l
            gcc lex.yy.c y.tab.c -o munch.exe

RUN
  munch program.mch            run the program
  munch                        open the menu (load, run, MIPS64, binary and hex)

Execution buffers burp output while the program is parsed and checked. Output is
printed only if the whole program completes without errors; on failure, only error
messages are printed.

IDE
cd C:\Users\USER\Downloads\Munch_Interpreter
python .\munch_ide.pyw
In the editor, Enter keeps the current indentation and adds two spaces after hungry or eat. Tab inserts two spaces.

WEB IDE
The browser-based IDE runs the Munch interpreter locally in JavaScript and does not
need munch.exe or a server-side runtime. Its Result tabs show program output, statement
flow, MIPS64 assembly, binary/hex instruction encodings, tokens, and a symbol table.
In browsers with file-picker support, Save opens a save dialog for new programs and
saves back to a file opened with Open. If the browser blocks direct file access,
Open falls back to a standard file picker and Save downloads a .mch copy instead.

To deploy on Vercel:
  1. Push this project to a GitHub repository.
  2. Import the repository in Vercel.
  3. Vercel can deploy this static site without a build command or dependencies.
     If prompted for settings, choose "Other" and use "." as the output directory.

The web IDE is also a static site: serve the project folder with any local web
server to try it. Its sample programs are loaded from samples/.
The IDE includes a concise language summary for quick reference.

COMPILER PHASES
  1 Lexical analysis    keywords, identifiers, numbers, text, operators
  2 Syntax analysis     grammar rules from the Munch CFG (BNF)
  3 Semantic analysis   symbol table, declare-before-use, type checking
  4 Translation         MIPS64 with binary and hexadecimal (menu M and B)
  5 Execution           evaluates the program and prints output

The MIPS64 translator loads integer literals using DADDIU only. Literals from
0 through 32767 can be translated; larger literals report "number too big to
translate". This is a translation limit, not a limit on Munch program execution.

LANGUAGE SUMMARY
  hungry eat ... full                 program block
  bite int x = 10.                    declare int    (bite int x. without a value)
  bite char s = "hello".              declare char (text)
  digest x = x + 1.                   assignment
  burp x.   burp "text".              print
  burp "Total: ", x.                  print several items on one line
  + - * / ( )                         arithmetic, usual precedence

TYPE RULES
  int   <- integer expression only
  char  <- text literal at declaration; text literal or an initialized char variable on assignment
  int / int is integer division (7 / 2 = 3), like C and Java
  A variable must be declared before use and given a value before it is read.