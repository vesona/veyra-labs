#!/usr/bin/env python3
"""Runs the app's log queries on Microsoft's Kusto emulator and lists where the results differ. See README.md."""
import json, re, sys, urllib.error, urllib.request

ENGINE = 'http://127.0.0.1:8080/v1/rest/'
open_url = urllib.request.build_opener(urllib.request.ProxyHandler({})).open

def post(path, command):
    body = json.dumps({'db': 'NetDefaultDB', 'csl': command}).encode()
    request = urllib.request.Request(ENGINE + path, body, {'Content-Type': 'application/json'})
    with open_url(request, timeout=60) as answer:
        return json.load(answer)['Tables'][0]

def load(table):
    columns = ', '.join(f'{name}: {type}' for name, type in table['columns'])
    name = table['table']
    post('mgmt', f'.drop table {name} ifexists')
    post('mgmt', f'.create table {name} ({columns})')
    def field(value):
        return '' if value == '' else '"' + value.replace('"', '""') + '"'
    rows = '\n'.join(','.join(field(v) for v in row) for row in table['rows'])
    post('mgmt', f'.ingest inline into table {name} <|\n' + rows)

def text(value, type):
    if value is None:
        return ''
    if type == 'bool':
        return 'true' if value else 'false'
    if type == 'datetime':
        return value.replace('T', ' ')[:19]
    if type == 'timespan':
        return re.sub(r'\.\d+$', '', value)
    if type == 'real':
        number = float(value)
        if number != number:
            return 'NaN'
        if number in (float('inf'), float('-inf')):
            return 'Infinity' if number > 0 else '-Infinity'
        return f'{number:.6f}'.rstrip('0').rstrip('.')
    if type == 'dynamic':
        value = json.loads(value) if isinstance(value, str) else value
        return json.dumps(value, separators=(',', ':'))
    return str(value)

def real(query):
    try:
        table = post('query', query)
    except urllib.error.HTTPError as e:
        message = e.read().decode()
        found = re.search(r'"@message":"(.*?)(?<!\\)"', message)
        return None, None, (found.group(1) if found else message)[:300]
    types = [c.get('ColumnType') or c.get('DataType', '').lower() for c in table['Columns']]
    return [c['ColumnName'] for c in table['Columns']], [[text(v, t) for v, t in zip(r, types)] for r in table['Rows']], None

def main(path):
    data = json.load(open(path))
    different = total = missing = 0
    for table in data['tables']:
        load(table)
        for case in table['cases']:
            total += 1
            columns, rows, error = real(case['query'])
            mine = case.get('error')
            if error or mine:
                if bool(error) == bool(mine):
                    continue
                # The app saying that it does not run something is allowed. Answering differently is not.
                if mine and re.search(r'not run here|does not run it|This practice search', mine):
                    missing += 1
                    continue
                why = f'real engine: {error or "runs, " + str(columns) + " " + str(rows[:3])}\n  app: {mine or "runs, " + str(case["columns"]) + " " + str(case["rows"][:3])}'
            elif columns != case['columns']:
                why = f'columns, real: {columns}\n  columns, app:  {case["columns"]}'
            elif rows == case['rows']:
                continue
            elif sorted(rows) == sorted(case['rows']):
                # Rows that tie in a sort may come in either order, so only the sorted columns must agree.
                keys = re.findall(r'(?:sort|order|top \d+) by (\w+)', case['query'])
                if all(k in columns and [r[columns.index(k)] for r in rows] == [r[columns.index(k)] for r in case['rows']] for k in keys):
                    continue
                why = f'order, real: {rows[:6]}\n  order, app:  {case["rows"][:6]}'
            else:
                why = f'rows, real: {len(rows)} {rows[:5]}\n  rows, app:  {len(case["rows"])} {case["rows"][:5]}'
            different += 1
            one_line = case['query'].replace('\n', ' ')
            print(f'[{table["name"]}] {one_line}\n  {why}')
    print(f'{total} queries, {different} differ, {missing} run only on the real engine and say so here')
    return 1 if different else 0

if __name__ == '__main__':
    sys.exit(main(sys.argv[1]))
