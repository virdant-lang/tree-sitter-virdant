/**
 * @file Tree-sitter grammar for Virdant.
 *
 * Mirrors the LALRPOP grammar in `virdant/src/syntax/virdant.lalrpop`
 * (summarized in `GRAMMAR.txt`) and the Logos lexer in
 * `virdant/src/syntax/token.rs`.  Each rule is annotated with the
 * production(s) it corresponds to.
 *
 * Note: `cosi`/`soci` and `client`/`server` are legacy spellings kept as
 * aliases of `outgoing`/`incoming` and `forward`/`reverse`.
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const PREC = {
  logical: 1,  // ExprBinOpLogical
  compare: 2,  // ExprBinOpCompare
  additive: 3, // ExprBinOpAdditive
};

/**
 * One or more `rule`s separated by commas (no trailing comma).
 *
 * @param {RuleOrLiteral} rule
 */
function sepBy1Comma(rule) {
  return seq(rule, repeat(seq(',', rule)));
}

/**
 * Zero or more `rule`s separated by commas, with an optional trailing comma.
 *
 * @param {RuleOrLiteral} rule
 */
function commaSepTrailing(rule) {
  return optional(seq(sepBy1Comma(rule), optional(',')));
}

/**
 * One or more `rule`s separated by commas, with an optional trailing comma.
 *
 * @param {RuleOrLiteral} rule
 */
function commaSep1Trailing(rule) {
  return seq(sepBy1Comma(rule), optional(','));
}

/**
 * `DocString? Annotations ...rest`
 *
 * @param {GrammarSymbols<string>} $
 * @param {RuleOrLiteral[]} rest
 */
function decorated($, ...rest) {
  return seq(
    optional(field('doc', $.doc_string)),
    repeat(field('annotation', $.annotation)),
    ...rest,
  );
}

/**
 * Arm bodies, shared by `IfArm` and `MatchArm` (each of which serves
 * both as a module statement and as an expression):
 *
 *     "=>" Expr | ArmBlock | <nested if> | <nested match> | <nested let>
 *
 * @param {GrammarSymbols<string>} $
 * @param {RuleOrLiteral} nestedIf
 * @param {RuleOrLiteral} nestedMatch
 * @param {RuleOrLiteral} nestedLet
 */
function armBody($, nestedIf, nestedMatch, nestedLet) {
  return choice(
    seq('=>', field('value', $._expression)),
    field('body', choice($.arm_block, nestedIf, nestedMatch, nestedLet)),
  );
}

/**
 * Component tail shared by all `ModDefStmtComponent` variants:
 *
 *     Ident ":" Type DependsonList? [DefaultClause?] [OnClause?] ItBlock?
 *
 * @param {GrammarSymbols<string>} $
 * @param {boolean} withDefault
 * @param {boolean} withOn
 * @param {boolean} withAsync
 */
function componentRest($, withDefault, withOn, withAsync) {
  const parts = [
    field('name', $.identifier),
    ':',
    field('type', $.type),
    optional(field('dependson', $.dependson_list)),
  ];
  if (withDefault) parts.push(optional(field('default', $.default_clause)));
  if (withOn) parts.push(optional(field('on', $.on_clause)));
  if (withAsync) parts.push(optional(field('async', 'async')));
  parts.push(optional(field('body', $.block)));
  return parts;
}

module.exports = grammar({
  name: 'virdant',

  // Logos skips `[ \n]+` and `//[^\n]*`.  We are slightly more lenient with
  // whitespace (tabs, CR) so that editors don't light up in red.
  extras: $ => [
    /\s/,
    $.comment,
  ],

  word: $ => $.identifier,

  // At statement position, `path [ ... ]` may either begin an indexed driver
  // (`path[i] <= x`) or the leading atom of an arm-block expression
  // (`{ path[i] : T }`).  The compiler's LR(1) parser resolves this with one
  // token of lookahead; the GLR parser defers the decision instead.
  conflicts: $ => [
    [$.indexed_driver, $._atom],
  ],

  supertypes: $ => [
    $._item,
    $._mod_stmt,
    $._expression,
    $._pattern,
  ],

  rules: {
    // =======================================================================
    // Package
    // =======================================================================

    // Package := DocBang? PackageStmt*
    // PackageStmt := PackageImport | Item
    source_file: $ => seq(
      optional(field('doc', $.package_doc)),
      repeat(choice($.import, $._item)),
    ),

    // DocBang := ("DocBang")+
    package_doc: $ => repeat1($.doc_bang),

    // PackageImport := "import" Ident
    import: $ => seq(
      'import',
      field('package', $.identifier),
    ),

    // DocString := ("DocComment")+
    doc_string: $ => repeat1($.doc_comment),

    // Annotation := "@" Ident "(" ArgList? ")" | "@" Ident
    annotation: $ => seq(
      '@',
      field('name', $.identifier),
      optional(field('arguments', $.arguments)),
    ),

    // =======================================================================
    // Items
    // =======================================================================

    // Item := ModDef | StructDef | UnionDef | EnumDef | BuiltinDef
    //       | SocketDef | PlatformDef
    _item: $ => choice(
      $.mod_def,
      $.struct_def,
      $.union_def,
      $.enum_def,
      $.builtin_def,
      $.socket_def,
      $.platform_def,
    ),

    // ModDef := DocString? Annotations "pub"? "ext"? "builtin"? "mod" Ident
    //           ForClause? Generics? "{" ModDefStmt* "}"
    mod_def: $ => decorated($,
      optional(field('pub', 'pub')),
      optional(field('ext', 'ext')),
      optional(field('builtin', 'builtin')),
      'mod',
      field('name', $.identifier),
      optional(field('for', $.for_clause)),
      optional(field('generics', $.generics)),
      '{',
      repeat($._mod_stmt),
      '}',
    ),

    // ForClause := "for" Ofness
    for_clause: $ => seq(
      'for',
      field('platform', $.ofness),
    ),

    // StructDef := DocString? Annotations "pub"? "builtin"? "struct" "type" Ident
    //              Generics? "{" StructDefStmt* "}"
    struct_def: $ => decorated($,
      optional(field('pub', 'pub')),
      optional(field('builtin', 'builtin')),
      'struct',
      'type',
      field('name', $.identifier),
      optional(field('generics', $.generics)),
      '{',
      repeat($.field_def),
      '}',
    ),

    // StructDefStmt := DocString? Annotations Ident ":" Type
    field_def: $ => decorated($,
      field('name', $.identifier),
      ':',
      field('type', $.type),
    ),

    // UnionDef := DocString? Annotations "pub"? "builtin"? "union" "type" Ident
    //             Generics? "{" UnionDefStmt* "}"
    union_def: $ => decorated($,
      optional(field('pub', 'pub')),
      optional(field('builtin', 'builtin')),
      'union',
      'type',
      field('name', $.identifier),
      optional(field('generics', $.generics)),
      '{',
      repeat($.ctor_def),
      '}',
    ),

    // UnionDefStmt := DocString? Annotations Ident ParamList?
    ctor_def: $ => decorated($,
      field('name', $.identifier),
      optional(field('parameters', $.param_list)),
    ),

    // ParamList := "(" Params? ")"
    // Params := Param | Params "," Param
    param_list: $ => seq(
      '(',
      optional(sepBy1Comma($.param)),
      ')',
    ),

    // Param := DocString? Annotations Ident ":" Type
    param: $ => decorated($,
      field('name', $.identifier),
      ':',
      field('type', $.type),
    ),

    // EnumDef := DocString? Annotations "pub"? "builtin"? "enum" "type" Ident
    //            Generics? "{" EnumDefStmt* "}"
    enum_def: $ => decorated($,
      optional(field('pub', 'pub')),
      optional(field('builtin', 'builtin')),
      'enum',
      'type',
      field('name', $.identifier),
      optional(field('generics', $.generics)),
      '{',
      repeat($.enumerant_def),
      '}',
    ),

    // EnumDefStmt :=
    //     DocString? Annotations Ident "=" Expr
    //   | DocString? Annotations Ident ParamList?
    //   | DocString? Annotations Ident ParamList "=" Expr
    enumerant_def: $ => decorated($,
      field('name', $.identifier),
      optional(field('parameters', $.param_list)),
      optional(seq('=', field('value', $._expression))),
    ),

    // BuiltinDef := DocString? Annotations "builtin" "type" Ident Generics?
    //               "{" "}"
    builtin_def: $ => decorated($,
      optional(field('pub', 'pub')),
      'builtin',
      'type',
      field('name', $.identifier),
      optional(field('generics', $.generics)),
      '{',
      '}',
    ),

    // Generics := "[" KindParamList "]"
    // KindParamList := (KindParam ",")* KindParam
    generics: $ => seq(
      '[',
      sepBy1Comma($.kind_param),
      ']',
    ),

    // KindParam := Ident ":" Kind
    kind_param: $ => seq(
      field('name', $.identifier),
      ':',
      field('kind', $.kind),
    ),

    // Kind := Ident
    kind: $ => field('name', $.identifier),

    // SocketDef := DocString? Annotations "pub"? "builtin"? "socket" Ident
    //              Generics? "{" SocketDefStmt* "}"
    socket_def: $ => decorated($,
      optional(field('pub', 'pub')),
      optional(field('builtin', 'builtin')),
      'socket',
      field('name', $.identifier),
      optional(field('generics', $.generics)),
      '{',
      repeat($.channel_def),
      '}',
    ),

    // SocketDefStmt :=
    //     DocString? Annotations CosiKw Ident ":" Type DependsonList?
    //   | DocString? Annotations SociKw Ident ":" Type DependsonList?
    // CosiKw := "cosi" | "outgoing"
    // SociKw := "soci" | "incoming"
    channel_def: $ => decorated($,
      field('direction', choice('cosi', 'outgoing', 'soci', 'incoming')),
      field('name', $.identifier),
      ':',
      field('type', $.type),
      optional(field('dependson', $.dependson_list)),
    ),

    // DependsonList := "dependson" DependsonPathList
    // DependsonPathList := (Path ",")* Path
    dependson_list: $ => seq(
      'dependson',
      sepBy1Comma(field('path', $.path)),
    ),

    // PlatformDef := DocString? Annotations "pub"? "builtin"? "platform" Ident
    //                "{" PlatformStmt* "}"
    // PlatformStmt := ModDefStmtComponent
    platform_def: $ => decorated($,
      optional(field('pub', 'pub')),
      optional(field('builtin', 'builtin')),
      'platform',
      field('name', $.identifier),
      '{',
      repeat($.component),
      '}',
    ),

    // =======================================================================
    // Module statements
    // =======================================================================

    // ModDefStmt := ModDefStmtCore | If | Match | Let
    // ModDefStmtCore := Component | Memory | Driver | IndexedDriver
    //                 | Instance | Socket | Unused | Initial
    _mod_stmt: $ => choice(
      $.component,
      $.memory_component,
      $.driver,
      $.indexed_driver,
      $.bidirectional_driver,
      $.mod_instance,
      $.socket_instance,
      $.unused_statement,
      $.initial_statement,
      $.if_expression,
      $.match_expression,
      $.let_expression,
    ),

    // ModDefStmtComponent :=
    //     DocString? Annotations "incoming"         Ident ":" Type DependsonList? OnClause? ItBlock?
    //   | DocString? Annotations "outgoing"         Ident ":" Type DependsonList? DefaultClause? OnClause? ItBlock?
    //   | DocString? Annotations "bus"              Ident ":" Type DependsonList? ItBlock?
    //   | DocString? Annotations "net"              Ident ":" Type DependsonList? ItBlock?
    //   | DocString? Annotations "outgoing" "wire"  Ident ":" Type DependsonList? DefaultClause? OnClause? ItBlock?
    //   | DocString? Annotations "outgoing" "reg"   Ident ":" Type DependsonList? DefaultClause? OnClause? ItBlock?
    //   | DocString? Annotations "wire"             Ident ":" Type DependsonList? OnClause? ItBlock?
    //   | DocString? Annotations "reg"              Ident ":" Type DependsonList? OnClause? ItBlock?
    component: $ => decorated($,
      choice(
        seq('incoming', ...componentRest($, false, true, true)),
        seq('outgoing', ...componentRest($, true, true, true)),
        seq('outgoing', 'wire', ...componentRest($, true, true, true)),
        seq('outgoing', 'reg', ...componentRest($, true, true, false)),
        seq('wire', ...componentRest($, false, true, true)),
        seq('reg', ...componentRest($, false, true, false)),
        seq('bus', ...componentRest($, false, false, false)),
        seq('net', ...componentRest($, false, false, false)),
      ),
    ),

    // ModDefStmtMemory := DocString? Annotations "memory" Ident "[" Expr "]"
    //                      ":" Type OnClause? MemoryBlock?
    // MemoryBlock := "{" MemoryBlockStmt* "}"
    memory_component: $ => decorated($,
      'memory',
      field('name', $.identifier),
      '[',
      field('depth', $._expression),
      ']',
      ':',
      field('type', $.type),
      optional(field('on', $.on_clause)),
      optional(field('body', $.memory_block)),
    ),

    // MemoryBlockStmt := ModDefStmtDriver | ModDefStmtIndexedDriver
    //                  | ModDefStmtUnused | ModDefStmtInitial
    //                  | If | Match | Let | ModDefStmtOnRegion
    memory_block: $ => seq(
      '{',
      repeat(choice(
        $.driver,
        $.indexed_driver,
        $.unused_statement,
        $.initial_statement,
        $.if_expression,
        $.match_expression,
        $.let_expression,
        $.on_region,
      )),
      '}',
    ),

    // ModDefStmtOnRegion := "on" Expr ModDefStmtBlock
    on_region: $ => seq(
      'on',
      field('clock', $._expression),
      field('body', $.block),
    ),

    // OnClause := "on" Expr
    on_clause: $ => seq(
      'on',
      field('clock', $._expression),
    ),

    // DefaultClause := "default" Expr
    default_clause: $ => seq(
      'default',
      field('value', $._expression),
    ),

    // ModDefStmtDriver := Path ":=" Expr | Path "<=" Expr
    //                   | Path "#=" Expr | Path "#-" Expr
    driver: $ => seq(
      field('target', $.path),
      field('operator', choice(':=', '<=', '#=', '#-')),
      field('value', $._expression),
    ),

    // ModDefStmtIndexedDriver :=
    //     Path "[" "dyn" Expr "]" "<=" Expr
    //   | Path "[" "dyn" Expr "]" ":=" Expr
    //   | Path "[" Nat "]" "<=" Expr
    //   | Path "[" Nat "]" ":=" Expr
    indexed_driver: $ => seq(
      field('target', $.path),
      '[',
      choice(
        seq('dyn', field('index', $._expression)),
        field('index', $.nat_literal),
      ),
      ']',
      field('operator', choice(':=', '<=')),
      field('value', $._expression),
    ),

    // ModDefStmtDriver := Path "#=#" Path | Path ":=:" Path
    bidirectional_driver: $ => seq(
      field('left', $.path),
      field('operator', choice(':=:', '#=#')),
      field('right', $.path),
    ),

    // ModDefStmtInstance := DocString? Annotations "mod" Ident "of" Ofness
    //                       GenericsParams? ItBlock?
    mod_instance: $ => decorated($,
      'mod',
      field('name', $.identifier),
      'of',
      field('module', $.ofness),
      optional(field('arguments', $.generic_args)),
      optional(field('body', $.block)),
    ),

    // ModDefStmtSocket :=
    //     DocString? Annotations ClientKw "socket" Ident "of" Ofness
    //         GenericsParams? ItBlock? WhereClause?
    //   | DocString? Annotations ServerKw "socket" Ident "of" Ofness
    //         GenericsParams? ItBlock? WhereClause?
    //   | DocString? Annotations ClientKw "socket" Ident "of" Ofness
    //         GenericsParams? WhereClause ItBlock
    //   | DocString? Annotations ServerKw "socket" Ident "of" Ofness
    //         GenericsParams? WhereClause ItBlock
    //
    // ClientKw := "client" | "forward"
    // ServerKw := "server" | "reverse"
    //
    // The where clause comes after the body, or (when required) before a
    // mandatory body.  A comma-separated clause list would be ambiguous with
    // the comma-separated entry list of a clause, so each clause carries its
    // own `where` keyword.
    socket_instance: $ => decorated($,
      field('role', choice('client', 'forward', 'server', 'reverse')),
      'socket',
      field('name', $.identifier),
      'of',
      field('socket', $.ofness),
      optional(field('arguments', $.generic_args)),
      choice(
        seq(
          optional(field('body', $.block)),
          optional(field('where', $.where_clause)),
        ),
        seq(
          field('where', $.where_clause),
          field('body', $.block),
        ),
      ),
    ),

    // WhereClause := WhereClauseList
    // WhereClauseList := ("where" WhereClauseItem)* ("where" WhereClauseItem)
    where_clause: $ => repeat1(seq('where', $.where_clause_item)),

    // WhereClauseItem := Path DependsonList
    where_clause_item: $ => seq(
      field('carrier', $.path),
      field('dependson', $.dependson_list),
    ),

    // If := "if" "{" IfArm* "}"
    // IfArm :=
    //     "when" Expr ("=>" Expr | ArmBlock | If | Match | Let)
    //   | "else"      ("=>" Expr | ArmBlock | If | Match | Let)
    //
    // `If` serves both as a module statement and as an expression.
    if_expression: $ => seq(
      'if',
      '{',
      repeat(alias($._if_arm, $.when_arm)),
      '}',
    ),

    _if_arm: $ => seq(
      choice(seq('when', field('condition', $._expression)), 'else'),
      armBody($, $.if_expression, $.match_expression, $.let_expression),
    ),

    // Match := "match" Expr "{" MatchArm* "}"
    // MatchArm :=
    //     "with" Pat ("=>" Expr | ArmBlock | If | Match | Let)
    //   | "else"      ("=>" Expr | ArmBlock | If | Match | Let)
    match_expression: $ => seq(
      'match',
      field('subject', $._expression),
      '{',
      repeat(alias($._match_arm, $.match_arm)),
      '}',
    ),

    _match_arm: $ => seq(
      choice(seq('with', field('pattern', $._pattern)), 'else'),
      armBody($, $.if_expression, $.match_expression, $.let_expression),
    ),

    // Let :=
    //     "let" LetBindingList ArmBlock
    //   | "let" LetBindingList "=>" Expr
    //   | "let" LetBindingList If
    //   | "let" LetBindingList Match
    // LetBindingList := LetBinding | LetBindingList "," LetBinding
    let_expression: $ => seq(
      'let',
      sepBy1Comma(field('binding', $.let_binding)),
      choice(
        field('body', $.arm_block),
        seq('=>', field('value', $._expression)),
        field('body', choice($.if_expression, $.match_expression)),
      ),
    ),

    // LetBinding := Ident ":" Type "=" Expr | Ident "=" Expr
    let_binding: $ => choice(
      seq(
        field('name', $.identifier),
        ':',
        field('type', $.type),
        '=',
        field('value', $._expression),
      ),
      seq(
        field('name', $.identifier),
        '=',
        field('value', $._expression),
      ),
    ),

    // ModDefStmtUnused := "unused" Path
    unused_statement: $ => seq(
      'unused',
      field('path', $.path),
    ),

    // ModDefStmtInitial := "initial" Path "<=" Expr
    initial_statement: $ => seq(
      'initial',
      field('target', $.path),
      '<=',
      field('value', $._expression),
    ),

    // ModDefStmtBlock := "{" ModDefStmt* "}"
    // ItBlock := ModDefStmtBlock
    block: $ => seq(
      '{',
      repeat($._mod_stmt),
      '}',
    ),

    // ArmBlock :=
    //     "{" ModDefStmt* "}"
    //   | "{" ArmBlockExpr "}"
    //
    // A single-expression arm block body: `{ <expr> }`.  This mirrors the
    // ordinary expression chain except that the top-level comparison may
    // not use `<=`, which at block-item position is a latched driver
    // (`lhs <= rhs`), not a comparison.  A top-level `<=` comparison in
    // this position must be parenthesized.
    arm_block: $ => seq(
      '{',
      choice(
        repeat($._mod_stmt),
        field('value', $._arm_block_expr),
      ),
      '}',
    ),

    // ArmBlockExpr := ArmBlockExpr BinOpLogical ArmBlockCompare | ArmBlockCompare
    _arm_block_expr: $ => choice(
      prec.left(PREC.logical, seq(
        field('left', $._arm_block_expr),
        field('operator', choice('&&', '||', '^^')),
        field('right', $._arm_block_compare),
      )),
      $._arm_block_compare,
    ),

    // ArmBlockCompare := ArmBlockCompare BinOpCompareNoLe ExprBinOpAdditive
    //                  | ExprBinOpAdditive
    // BinOpCompareNoLe := "<" | ">" | ">=" | "==" | "!="
    _arm_block_compare: $ => choice(
      prec.left(PREC.compare, seq(
        field('left', $._arm_block_compare),
        field('operator', choice('<', '>', '>=', '==', '!=')),
        field('right', $._arm_block_additive),
      )),
      $._arm_block_additive,
    ),

    // ExprBinOpAdditive chain (shared with the main expression grammar)
    _arm_block_additive: $ => choice(
      prec.left(PREC.additive, seq(
        field('left', $._arm_block_additive),
        field('operator', choice('+', '+.', '-', '-.', '&', '|', '^')),
        field('right', $._unary_operand),
      )),
      $._unary_operand,
    ),

    // =======================================================================
    // Types
    // =======================================================================

    // Type := Ofness GenericsParams?
    type: $ => seq(
      field('name', $.ofness),
      optional(field('arguments', $.generic_args)),
    ),

    // GenericsParams := "[" GenericsArgList "]"
    // GenericsArgList := (GenericsArg ",")* GenericsArg
    // GenericsArg := Nat | Type
    generic_args: $ => seq(
      '[',
      sepBy1Comma(field('argument', choice($.nat_literal, $.type))),
      ']',
    ),

    // Ofness := Ident | Ident "::" Ident
    ofness: $ => choice(
      field('name', $.identifier),
      seq(
        field('package', $.identifier),
        '::',
        field('name', $.identifier),
      ),
    ),

    // =======================================================================
    // Expressions
    // =======================================================================

    // Expr := If | Match | Let | ExprStruct | ExprBinOpLogical
    _expression: $ => choice(
      $.if_expression,
      $.match_expression,
      $.let_expression,
      $.struct_expression,
      $._operand,
    ),

    // ExprBinOpLogical / ExprBinOpCompare / ExprBinOpAdditive / ExprUnOp
    //
    // Note: `if`, `match`, `let`, and `${ ... }` can not appear as an
    // operand without parentheses.
    _operand: $ => choice(
      $.binary_expression,
      $._unary_operand,
    ),

    // ExprUnOp := UnOp ExprUnOp | "tap" Path | ExprAscription
    _unary_operand: $ => choice(
      $.unary_expression,
      $.tap_expression,
      $.ascription_expression,
      $._primary_expression,
    ),

    // ExprBinOpLogical  := ExprBinOpLogical  BinOpLogical  ExprBinOpCompare
    // ExprBinOpCompare  := ExprBinOpCompare  BinOpCompare  ExprBinOpAdditive
    // ExprBinOpAdditive := ExprBinOpAdditive BinOpAdditive ExprUnOp
    binary_expression: $ => {
      const table = [
        [PREC.logical, choice('&&', '||', '^^')],
        [PREC.compare, choice('<', '<=', '>', '>=', '==', '!=')],
        [PREC.additive, choice('+', '+.', '-', '-.', '&', '|', '^')],
      ];
      return choice(...table.map(([precedence, operator]) =>
        prec.left(/** @type {number} */ (precedence), seq(
          field('left', $._operand),
          field('operator', /** @type {Rule} */ (operator)),
          field('right', $._operand),
        )),
      ));
    },

    // ExprUnOp := UnOp ExprUnOp | "tap" Path
    // UnOp := "-" | "~" | "!"
    unary_expression: $ => seq(
      field('operator', choice('-', '~', '!')),
      field('operand', $._unary_operand),
    ),

    // ExprUnOp := "tap" Path
    tap_expression: $ => seq(
      'tap',
      field('value', $.path),
    ),

    // ExprAscription := ExprPrimary ":" Type
    ascription_expression: $ => seq(
      field('value', $._primary_expression),
      ':',
      field('type', $.type),
    ),

    // ExprPrimary := Ofness "(" ArgList? ")"
    //              | ExprPrimary "->" Ident
    //              | ExprPrimary "[" "dyn" Expr "]"
    //              | ExprPrimary "[" Index "]"
    //              | ExprPrimary "[" Index ".." Index "]"
    //              | "@" Ident "(" ArgList? ")"
    //              | ExprAtom
    _primary_expression: $ => choice(
      $.call_expression,
      $.field_expression,
      $.dyn_index_expression,
      $.index_expression,
      $.slice_expression,
      $.ctor_expression,
      $._atom,
    ),

    // ExprPrimary := Ofness "(" ArgList? ")"
    call_expression: $ => seq(
      field('function', $.ofness),
      field('arguments', $.arguments),
    ),

    // ExprPrimary := ExprPrimary "->" Ident
    field_expression: $ => seq(
      field('value', $._primary_expression),
      '->',
      field('field', $.identifier),
    ),

    // ExprPrimary := ExprPrimary "[" "dyn" Expr "]"
    dyn_index_expression: $ => seq(
      field('value', $._primary_expression),
      '[',
      'dyn',
      field('index', $._expression),
      ']',
    ),

    // ExprPrimary := ExprPrimary "[" Index "]"
    // Index := "Nat"
    index_expression: $ => seq(
      field('value', $._primary_expression),
      '[',
      field('index', $.nat_literal),
      ']',
    ),

    // ExprPrimary := ExprPrimary "[" Index ".." Index "]"
    slice_expression: $ => seq(
      field('value', $._primary_expression),
      '[',
      field('high', $.nat_literal),
      '..',
      field('low', $.nat_literal),
      ']',
    ),

    // ExprPrimary := "@" Ident "(" ArgList? ")"
    // ExprAtom    := "@" Ident
    ctor_expression: $ => seq(
      '@',
      field('name', $.identifier),
      optional(field('arguments', $.arguments)),
    ),

    // "(" ArgList? ")"
    // ArgList := (Expr ",")+ Expr ","? | Expr ","?
    arguments: $ => seq(
      '(',
      commaSepTrailing($._expression),
      ')',
    ),

    // ExprAtom := Path | WordLit | BitLit | "Str" | "#" Ident | "@" Ident
    //           | "?" | "dontcare" | "(" Expr ")"
    _atom: $ => choice(
      $.path,
      $.nat_literal,
      $.word_literal,
      $.bit_literal,
      $.string_literal,
      $.enumerant_expression,
      $.hole,
      $.dontcare,
      $.parenthesized_expression,
    ),

    // ExprAtom := "#" Ident
    enumerant_expression: $ => seq(
      '#',
      field('name', $.identifier),
    ),

    // ExprAtom := "?"
    hole: _ => '?',

    // ExprAtom := "dontcare"
    // Pat      := "dontcare"
    dontcare: _ => 'dontcare',

    // ExprAtom := "(" Expr ")"
    parenthesized_expression: $ => seq(
      '(',
      field('expression', $._expression),
      ')',
    ),

    // ExprStruct := "$" "{" AssignList "}"
    // AssignList := (Assign ",")* Assign ","? | Expr ","? | <empty>
    struct_expression: $ => seq(
      '$',
      '{',
      optional(choice(
        commaSep1Trailing($.assign),
        seq(field('value', $._expression), optional(',')),
      )),
      '}',
    ),

    // Assign := Ident "=" Expr
    assign: $ => seq(
      field('name', $.identifier),
      '=',
      field('value', $._expression),
    ),

    // Path := Ident ("." Ident)* | "it" ("." Ident)*
    path: $ => seq(
      choice($.identifier, $.it),
      repeat(seq('.', $.identifier)),
    ),

    it: _ => 'it',

    // =======================================================================
    // Patterns
    // =======================================================================

    // Pat := "#" Ident | "@" Ident | "@" Ident "(" PatList ")" | WordLit
    //      | BitLit | Ident | "dontcare"
    _pattern: $ => choice(
      $.enumerant_pattern,
      $.ctor_pattern,
      $.nat_literal,
      $.word_literal,
      $.bit_literal,
      $.binding_pattern,
      $.dontcare,
    ),

    // Pat := "#" Ident
    enumerant_pattern: $ => seq(
      '#',
      field('name', $.identifier),
    ),

    // Pat := "@" Ident | "@" Ident "(" PatList ")"
    ctor_pattern: $ => seq(
      '@',
      field('name', $.identifier),
      optional(field('arguments', $.pattern_list)),
    ),

    // "(" PatList ")"
    // PatList := (Pat ",")+ Pat ","? | Pat ","? | <empty>
    pattern_list: $ => seq(
      '(',
      commaSepTrailing($._pattern),
      ')',
    ),

    // Pat := Ident
    binding_pattern: $ => field('name', $.identifier),

    // =======================================================================
    // Literals & tokens
    // =======================================================================

    // BitLit := "true" | "false"
    bit_literal: _ => choice('true', 'false'),

    // "Nat": decimal, binary, or hex.  Single underscores may separate digits.
    nat_literal: _ => token(choice(
      /[0-9](_?[0-9])*/,
      /0b[01](_?[01])*/,
      /0x[0-9a-fA-F](_?[0-9a-fA-F])*/,
    )),

    // "Word": a Nat with a `w<width>` suffix (no underscores in the width).
    word_literal: _ => token(choice(
      /[0-9](_?[0-9])*w[0-9]+/,
      /0b[01](_?[01])*w[0-9]+/,
      /0x[0-9a-fA-F](_?[0-9a-fA-F])*w[0-9]+/,
    )),

    // "Str" := "([^"\\]|\\[abefnrtv\\'"?]|\\x[0-9a-fA-F]{2}|\\[0-7]{1,3})*"
    string_literal: $ => seq(
      '"',
      repeat(choice(
        $.string_content,
        $.escape_sequence,
      )),
      token.immediate('"'),
    ),

    string_content: _ => token.immediate(prec(1, /[^"\\]+/)),

    escape_sequence: _ => token.immediate(choice(
      /\\[abefnrtv\\'"?]/,
      /\\x[0-9a-fA-F]{2}/,
      /\\[0-7]{1,3}/,
    )),

    // "Ident"
    identifier: _ => /[_a-zA-Z][_a-zA-Z0-9]*/,

    // "DocComment"
    doc_comment: _ => token(prec(1, /\/\/>[^\n]*/)),

    // "DocBang"
    doc_bang: _ => token(prec(1, /\/\/![^\n]*/)),

    // Skipped by the lexer: `//[^\n]*`.
    //
    // Doc comments (`//>`, `//!`) in positions where the compiler does not
    // accept them fall back to being ordinary comments here.
    comment: _ => token(/\/\/[^\n]*/),
  },
});
