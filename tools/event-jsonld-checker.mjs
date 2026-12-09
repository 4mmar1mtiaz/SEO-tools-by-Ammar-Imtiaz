#!/usr/bin/env node
/*
MIT License

Copyright (c) 2026 rrishijain

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
import { readFile } from 'node:fs/promises';

const schemaType = value => typeof value === 'string'
  ? value.replace(/^https?:\/\/schema\.org\//, '').replace(/^schema:/, '')
  : '';
const list = value => Array.isArray(value) ? value : [value];
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const supportedEventTypes = new Set(['Event', 'EducationEvent', 'ConferenceEvent']);

function eventNodes(value) {
  if (Array.isArray(value)) return value.flatMap(eventNodes);
  if (!object(value)) return [];
  const current = list(value['@type']).some(type => supportedEventTypes.has(schemaType(type)))
    ? [value]
    : [];
  return current.concat(eventNodes(value['@graph']));
}

function dateValue(value) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/);
  if (!match) return null;
  const calendar = new Date(match[1]);
  if (Number.isNaN(calendar.valueOf()) || calendar.toISOString().slice(0, 10) !== match[1]) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : { parsed, isDay: value.length === 10 };
}

function issuesFor(event) {
  const issues = [];
  if (!nonempty(event.name)) issues.push('Missing event name.');
  const location = list(event.location).filter(item => nonempty(item) || (object(item) && Object.keys(item).length));
  if (!location.length) issues.push('Missing event location.');
  if (schemaType(event.eventAttendanceMode) === 'OnlineEventAttendanceMode') {
    const online = location.some(item => object(item) && list(item['@type']).some(type => schemaType(type) === 'VirtualLocation'));
    if (!online) issues.push('Online attendance mode needs a VirtualLocation.');
  }
  if (event.eventSchedule !== undefined) {
    if (!list(event.eventSchedule).some(item => object(item) && Object.keys(item).length)) issues.push('Provide a schedule object for eventSchedule.');
    if (event.startDate !== undefined || event.endDate !== undefined) issues.push('Use the schedule or top-level dates, not both.');
    return issues;
  }
  const start = dateValue(event.startDate);
  const end = dateValue(event.endDate);
  if (!start) issues.push('Provide startDate as YYYY-MM-DD or an ISO timestamp with a time zone.');
  if (event.endDate !== undefined && !end) issues.push('Provide endDate as YYYY-MM-DD or an ISO timestamp with a time zone.');
  if (start && end && start.isDay !== end.isDay) issues.push('Use the same date precision for startDate and endDate.');
  if (start && end && start.isDay === end.isDay && end.parsed < start.parsed) issues.push('endDate is earlier than startDate.');
  return issues;
}

function checkEventJson(text) {
  const nodes = eventNodes(JSON.parse(text.replace(/^\uFEFF/, '')));
  if (!nodes.length) {
    return {
      eventCount: 0,
      issues: ['No Event, EducationEvent, or ConferenceEvent object found at the root or inside @graph.']
    };
  }
  return {
    eventCount: nodes.length,
    issues: nodes.flatMap((event, index) =>
      issuesFor(event).map(issue => 'Event ' + (index + 1) + ': ' + issue))
  };
}

const [file, ...extra] = process.argv.slice(2);
if (!file || extra.length || file === '--help') {
  console.log('Usage: node check-event.mjs <event.json>');
  process.exitCode = file === '--help' ? 0 : 2;
} else {
  try {
    const { eventCount, issues } = checkEventJson(await readFile(file, 'utf8'));
    if (issues.length) {
      for (const issue of issues) console.error(issue);
      process.exitCode = 1;
    } else {
      console.log('Checked ' + eventCount + ' Event object(s). No issues found in the checks this script runs.');
    }
  } catch (error) {
    console.error('Could not read JSON: ' + error.message);
    process.exitCode = 2;
  }
}
