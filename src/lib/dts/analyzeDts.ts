import type {
  Identifier,
  ModuleBlock,
  ModuleDeclaration,
  ModifierLike,
  Node,
  NodeArray,
  StringLiteral,
  TypeParameterDeclaration,
} from 'typescript/ast'

import {
  SyntaxKind,
  isClassDeclaration,
  isEnumDeclaration,
  isExternalModule,
  isFunctionDeclaration,
  isInterfaceDeclaration,
  isModuleDeclaration,
  isPropertySignatureDeclaration,
  isTypeAliasDeclaration,
  isVariableDeclaration,
  isVariableStatement,
} from 'typescript/ast'
import { getTsApi } from '../tsApi.js'

/**
 * One line of the generated probe file. The probe is type-checked in memory;
 * diagnostics on a line are attributed to the symbol that owns the line.
 *
 * Rendering:
 * - importType        -> `import type { name } from 'from'`
 * - importValue       -> `import { name } from 'from'`
 * - sideEffectImport  -> `import 'from'`
 * - typeRef plain,!value     -> `type alias = target`
 * - typeRef plain,value      -> `type alias = typeof target`
 * - typeRef globalThis       -> `type alias = typeof globalThis.target`
 */
export type ProbeLine =
  | { kind: 'importType'; name: string; from: 'file' | string }
  | { kind: 'importValue'; name: string; from: 'file' | string }
  | { kind: 'sideEffectImport'; from: string }
  | {
      kind: 'typeRef'
      alias: string
      target: string
      value: boolean
      via: 'plain' | 'globalThis'
      /** Number of type parameters the referenced type/generic expects. When set,
       * the probe renders the type with `unknown` placeholders so generic types
       * can be referenced without passing concrete type arguments (e.g.
       * `type p_CreateAuth = CreateAuth<unknown>` instead of an error TS2314). */
      arity?: number
    }

export interface DtsSymbol {
  /** Unique key within the file, e.g. `interface:AppInstance` */
  key: string
  /** Human readable name for the test, e.g. `interface AppInstance` */
  displayName: string
  /** What is being verified */
  info: string
  /** Probe lines; all are attributed to this symbol */
  lines: ProbeLine[]
}

export interface DtsAnalysis {
  /** true when the file has top-level import/export (module) - otherwise ambient script */
  isModule: boolean
  symbols: DtsSymbol[]
}

/**
 * Parse a .d.ts source and extract the declared symbols that can be verified
 * by type-checking a probe:
 *
 * - interfaces / type aliases / classes / enums  -> type reference
 * - functions / variables                        -> typeof reference
 * - `declare module "x"`                         -> import its exports
 * - `declare global { var x }`                   -> typeof x
 * - `declare global { interface GlobalThis { x } }` -> typeof globalThis.x
 *
 * Non-exported declarations in module files are not reachable from outside
 * and are skipped.
 */
export const analyzeDts = (source: string, fileName: string): DtsAnalysis => {
  const retained = getTsApi().createSourceFile(fileName, source, {})
  try {
    const sf = retained.sourceFile
    const isModule = isExternalModule(sf)
    const symbols: DtsSymbol[] = []
    const seen = new Set<string>()

    const add = (symbol: DtsSymbol): void => {
      if (!seen.has(symbol.key)) {
        seen.add(symbol.key)
        symbols.push(symbol)
      }
    }

    const isExported = (node: Node): boolean =>
      ((node as { modifiers?: readonly ModifierLike[] }).modifiers ?? []).some(
        m => m.kind === SyntaxKind.ExportKeyword,
      )

    const getTypeParameterCount = (node: Node): number | undefined => {
      const tp = (node as { typeParameters?: NodeArray<TypeParameterDeclaration> }).typeParameters
      return tp?.length
    }

    /**
     * Collect one named declaration (interface/type/class/enum/function/variable).
     * `scope` is 'file' or the ambient module specifier it lives in.
     */
    const collectNamed = (node: Node, scope: 'file' | string, label: string): void => {
      const nameNode = (node as { name?: Node }).name
      if (!nameNode || nameNode.kind !== SyntaxKind.Identifier) {
        return
      }
      const name = (nameNode as Identifier).text

      // module files: only exported declarations are reachable from a probe
      if (scope === 'file' && isModule && !isExported(node)) {
        return
      }

      const isValue =
        isFunctionDeclaration(node) || isVariableDeclaration(node) || isClassDeclaration(node)

      let lines: ProbeLine[]
      if (scope === 'file' && !isModule) {
        // ambient script file: names are global, the probe references them directly
        lines = [
          { kind: 'typeRef', alias: `p_${name}`, target: name, value: isValue, via: 'plain' },
        ]
      } else if (isValue) {
        lines = [
          { kind: 'importValue', name, from: scope },
          { kind: 'typeRef', alias: `p_${name}`, target: name, value: true, via: 'plain' },
        ]
      } else {
        lines = [
          { kind: 'importType', name, from: scope },
          { kind: 'typeRef', alias: `p_${name}`, target: name, value: false, via: 'plain' },
        ]
      }

      // Capture generic arity so the probe can instantiate with `unknown` placeholders
      const arity = getTypeParameterCount(node)
      if (arity !== undefined) {
        for (const line of lines) {
          if (line.kind === 'typeRef') {
            line.arity = arity
          }
        }
      }

      add({
        key: scope === 'file' ? `${label}:${name}` : `${label}:${scope}#${name}`,
        displayName: scope === 'file' ? `${label} ${name}` : `${label} ${scope}#${name}`,
        info:
          scope === 'file'
            ? `${label} ${name} is declared and usable`
            : `${name} is exported by ambient module "${scope}"`,
        lines,
      })
    }

    /** Collect the exports of an ambient module declaration. */
    const collectModuleBody = (mod: ModuleDeclaration): void => {
      const nameNode = mod.name
      if (nameNode.kind !== SyntaxKind.StringLiteral) {
        return
      }
      const moduleName = (nameNode as StringLiteral).text
      const body = mod.body as ModuleBlock | undefined

      if (!body || body.statements.length === 0) {
        // shorthand ambient module (`declare module "x";`) - just verify it resolves
        add({
          key: `module:${moduleName}`,
          displayName: `module ${moduleName}`,
          info: `ambient module "${moduleName}" is declared`,
          lines: [{ kind: 'sideEffectImport', from: moduleName }],
        })
        return
      }

      for (const stmt of body.statements) {
        if (!isExported(stmt)) {
          continue
        }
        if (
          isInterfaceDeclaration(stmt) ||
          isTypeAliasDeclaration(stmt) ||
          isEnumDeclaration(stmt)
        ) {
          collectNamed(stmt, moduleName, 'type')
        } else if (isClassDeclaration(stmt)) {
          collectNamed(stmt, moduleName, 'class')
        } else if (isFunctionDeclaration(stmt)) {
          collectNamed(stmt, moduleName, 'function')
        } else if (isVariableStatement(stmt)) {
          for (const decl of stmt.declarationList.declarations) {
            collectNamed(decl, moduleName, 'value')
          }
        }
      }
    }

    /** Collect globals from `declare global { ... }`. */
    const collectGlobal = (mod: ModuleDeclaration): void => {
      const body = mod.body as ModuleBlock | undefined
      if (!body) {
        return
      }
      for (const stmt of body.statements) {
        if (isVariableStatement(stmt)) {
          for (const decl of stmt.declarationList.declarations) {
            if (decl.name.kind !== SyntaxKind.Identifier) {
              continue
            }
            const name = (decl.name as Identifier).text
            add({
              key: `global:${name}`,
              displayName: `global ${name}`,
              info: `global variable "${name}" is declared`,
              lines: [
                { kind: 'typeRef', alias: `p_${name}`, target: name, value: true, via: 'plain' },
              ],
            })
          }
        } else if (
          isInterfaceDeclaration(stmt) &&
          (stmt.name as Identifier).text === 'GlobalThis'
        ) {
          for (const member of stmt.members) {
            if (
              !isPropertySignatureDeclaration(member) ||
              member.name.kind !== SyntaxKind.Identifier
            ) {
              continue
            }
            const name = (member.name as Identifier).text
            add({
              key: `global:${name}`,
              displayName: `globalThis.${name}`,
              info: `globalThis property "${name}" is declared`,
              lines: [
                {
                  kind: 'typeRef',
                  alias: `p_${name}`,
                  target: name,
                  value: false,
                  via: 'globalThis',
                },
              ],
            })
          }
        }
      }
    }

    for (const stmt of sf.statements) {
      if (isModuleDeclaration(stmt)) {
        const isGlobal =
          stmt.name.kind === SyntaxKind.Identifier && (stmt.name as Identifier).text === 'global'
        if (isGlobal) {
          collectGlobal(stmt)
        } else {
          collectModuleBody(stmt)
        }
        continue
      }

      if (isInterfaceDeclaration(stmt)) {
        collectNamed(stmt, 'file', 'interface')
      } else if (isTypeAliasDeclaration(stmt)) {
        collectNamed(stmt, 'file', 'type')
      } else if (isClassDeclaration(stmt)) {
        collectNamed(stmt, 'file', 'class')
      } else if (isEnumDeclaration(stmt)) {
        collectNamed(stmt, 'file', 'enum')
      } else if (isFunctionDeclaration(stmt)) {
        collectNamed(stmt, 'file', 'function')
      } else if (isVariableStatement(stmt)) {
        for (const decl of stmt.declarationList.declarations) {
          collectNamed(decl, 'file', 'value')
        }
      }
    }

    return { isModule, symbols }
  } finally {
    // Release the remote source-file lease - the analysis above is done with it.
    retained.dispose()
  }
}
