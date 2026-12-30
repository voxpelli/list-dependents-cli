import { semverIntersect } from '@voxpelli/semver-set';
import { getObjectValueByPath, getValueByPath } from '@voxpelli/typed-utils';
import {
  getOutputStyler,
  mdastLinkify,
  mdastTableHelper,
} from 'markdown-or-chalk';
import { minVersion } from 'semver';

import { getStringLikeValueByPath } from '../utils/typed-utils.js';
import { htmlReportEnd, htmlReportStart } from './html-report.js';

/** @typedef {import('markdown-or-chalk').PhrasingContentOrStringList} PhrasingContentOrStringList */
/** @typedef {[PhrasingContentOrStringList, string, string, ...PhrasingContentOrStringList[]]} TableRow */

/**
 * @param {AsyncIterable<unknown>|import('../cli-types.d.ts').CliDependentsItem[]} collection
 * @param {import('../cli-types.d.ts').FormatContext} context
 * @returns {AsyncGenerator<string, void, undefined>}
 */
export async function * formatList (collection, context) {
  const {
    pkgFields = [],
    skipLinks,
    style = 'ansi',
  } = context;

  const format = getOutputStyler(style);

  // The formatter's HTML emphasis methods accept rendered fragments.
  /**
   * @param {string} value
   * @returns {string}
   */
  const literal = value => style === 'html'
    ? value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    : value;

  /**
   * @param {string} value
   * @returns {string}
   */
  const summaryLine = value => style === 'html' ? `<p>${value}</p>\n` : value + '\n';

  /** @type {TableRow[]} */
  const tableData = [
    ['Name', 'Dependents', 'Downloads', ...pkgFields],
  ];

  /** @type {Record<string, string|undefined>} */
  const fieldSemVerIntersection = {};

  /** @type {Record<string, import('semver').SemVer|undefined>} */
  const fieldSemVerMin = {};

  /** @type {Record<string, string[]>} */
  const fieldSemVerMinNames = {};

  /** @type {Record<string, string[]>} */
  const fieldSemVerMinMajorNames = {};

  for (const field of pkgFields) {
    if (
      field.startsWith('engines.') ||
      field.startsWith('dependencies.') ||
      field.startsWith('devDependencies.') ||
      field.startsWith('peerDependencies.')
    ) {
      fieldSemVerIntersection[field] = '*';
      fieldSemVerMin[field] = undefined;
    }
  }

  for await (const item of collection) {
    const name = getStringLikeValueByPath(item, 'name');

    if (!name) {
      continue;
    }

    const pkg = pkgFields.length ? getObjectValueByPath(item, 'pkg') : undefined;

    /** @type {TableRow} */
    const row = [
      mdastLinkify(name, `https://www.npmjs.com/package/${name}`, skipLinks),
      getStringLikeValueByPath(item, 'dependentCount') || '',
      getStringLikeValueByPath(item, 'downloads') || '',
    ];

    for (const field of pkgFields) {
      const pathValue = getValueByPath(pkg, field.split('.'));

      if (!pathValue) {
        row.push('-');
        continue;
      }

      if (typeof pathValue.value !== 'string') {
        row.push([{
          type: 'inlineCode',
          value: JSON.stringify(pathValue.value),
        }]);
        continue;
      }

      row.push([{ type: 'inlineCode', value: pathValue.value }]);

      if (fieldSemVerIntersection[field]) {
        fieldSemVerIntersection[field] = semverIntersect(fieldSemVerIntersection[field], pathValue.value, { loose: true });
      }

      const min = minVersion(pathValue.value);

      if (min) {
        const comparison = fieldSemVerMin[field]?.compare(min);

        if (comparison === undefined || comparison === 1) {
          fieldSemVerMinMajorNames[field] = fieldSemVerMin[field]?.major === min.major
            ? [
                ...fieldSemVerMinMajorNames[field] || [],
                ...fieldSemVerMinNames[field] || [],
              ]
            : [];

          fieldSemVerMin[field] = min;
          fieldSemVerMinNames[field] = [name];
        } else if (comparison === 0) {
          fieldSemVerMinNames[field]?.push(name);
        }
      }
    }

    tableData.push(row);
  }

  const table = format.fromMdast(mdastTableHelper(
    tableData,
    ['left', 'right', 'right', ...pkgFields.map(() => /** @type {const} */ ('center'))]
  ));

  if (style !== 'html') {
    yield format.header('Modules') + '\n';
    yield table + '\n';
  }

  /** @type {string[]} */
  const intersections = [];

  for (const [field, intersection] of Object.entries(fieldSemVerIntersection)) {
    if (intersection !== '*') {
      intersections.push(format.bold(literal(field)) + ': ' + literal(intersection || 'no overlapping version ranges'));
    }
  }

  /** @type {string[]} */
  const minVersions = [];

  for (const [field, min] of Object.entries(fieldSemVerMin)) {
    minVersions.push(
      format.bold(literal(field)) + ': ' + (
        min
          ? min.format() + ' ' + format.italic(literal(`(${fieldSemVerMinNames[field]?.join(', ')})`)) +
            (
              fieldSemVerMinMajorNames[field]?.length
                ? ' ' + format.italic(literal(`(Also including some ${min.major}.x.x release: ${fieldSemVerMinMajorNames[field]?.join(', ')})`))
                : ''
            )
          : 'no min version'
      )
    );
  }

  /** @type {[string, string[]][]} */
  const summaries = [
    ['Intersection of versions', intersections],
    ['Lowest included versions', minVersions],
  ];

  const hasSummaries = summaries.some(([, lines]) => lines.length > 0);

  if (style === 'html') {
    yield htmlReportStart;
    yield format.header('Dependents report') + '\n';

    if (hasSummaries) yield '<div class="version-summaries">\n';
  }

  for (const [heading, lines] of summaries) {
    if (lines.length === 0) continue;

    if (style === 'html') yield '<section class="version-summary">\n';

    yield format.header(heading, 2) + '\n';

    for (const line of lines) yield summaryLine(line);

    if (style === 'html') yield '</section>\n';
  }

  if (style === 'html') {
    if (hasSummaries) yield '</div>\n';

    yield format.header('Modules', 2) + '\n';
    yield '<div class="report-table" role="region" aria-label="Modules table" tabindex="0">\n';
    yield table + '\n';
    yield '</div>\n';
    yield htmlReportEnd;
  } else if (style === 'markdown') {
    yield '\n_Generated using [`list-dependents-cli`](https://github.com/voxpelli/list-dependents-cli)._\n';
  }
}
