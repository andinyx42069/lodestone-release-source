"""Import the user-provided HUD ZIP-COUNTY workbook without third-party packages.

This build-time command reads a local workbook; it performs no network access.
The original workbook is never changed or copied into the application source.
Ratio values remain their original decimal strings, not rounded percentages.
"""
from pathlib import Path
from collections import Counter, defaultdict
from decimal import Decimal, InvalidOperation
import argparse, hashlib, json, re, zipfile
import xml.etree.ElementTree as ET

APP = Path(__file__).resolve().parents[1]
FIELDS = ['zip', 'geoid', 'city', 'state', 'res_ratio', 'bus_ratio', 'oth_ratio', 'tot_ratio']
NS = {'x': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
DEFAULT_SHA256 = '1175d0496ea66ec6a571ce47adb63502ef8485b20e8f1ded635ea0ff351f5627'
def encoded(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode('utf8')
def sha(value):
    return hashlib.sha256(value).hexdigest()

def normalized_id(value):
    try:
        number = Decimal(value)
    except InvalidOperation as error:
        raise ValueError('Invalid ZIP/GEOID in workbook') from error
    if not number.is_finite() or number != number.to_integral_value() or number < 0:
        raise ValueError('ZIP/GEOID must be a nonnegative integer')
    result = str(int(number)).zfill(5)
    if not re.fullmatch(r'\d{5}', result):
        raise ValueError('ZIP/GEOID must fit exactly five digits')
    return result

def read_workbook(filename):
    with zipfile.ZipFile(filename) as archive:
        strings = []
        if 'xl/sharedStrings.xml' in archive.namelist():
            strings = [''.join(item.itertext()) for item in ET.fromstring(archive.read('xl/sharedStrings.xml')).findall('x:si', NS)]
        workbook = ET.fromstring(archive.read('xl/workbook.xml'))
        sheets = workbook.findall('x:sheets/x:sheet', NS)
        if len(sheets) != 1:
            raise ValueError('Expected the single-sheet HUD workbook')
        rid = sheets[0].get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id')
        relations = ET.fromstring(archive.read('xl/_rels/workbook.xml.rels'))
        target = next(item.get('Target') for item in relations if item.get('Id') == rid)
        sheet_path = target.lstrip('/') if target.startswith('/') else 'xl/' + target
        parsed = ET.fromstring(archive.read(sheet_path))
        matrix = []
        for row in parsed.findall('x:sheetData/x:row', NS):
            values = {}
            for cell in row.findall('x:c', NS):
                if cell.find('x:f', NS) is not None:
                    raise ValueError('Unexpected formula in HUD source workbook')
                column = re.sub(r'\d', '', cell.get('r', ''))
                value = cell.findtext('x:v', '', NS)
                if cell.get('t') == 's':
                    value = strings[int(value)]
                elif cell.get('t') == 'inlineStr':
                    value = ''.join(cell.find('x:is', NS).itertext())
                values[column] = value
            if any(values.values()):
                matrix.append(values)
    header = [matrix[0].get(chr(65 + i), '').strip().lower() for i in range(len(FIELDS))]
    if header != FIELDS:
        raise ValueError('Unexpected HUD workbook columns: ' + repr(header))
    rows = []
    for source in matrix[1:]:
        row = [source.get(chr(65 + i), '') for i in range(len(FIELDS))]
        row[0], row[1] = normalized_id(row[0]), normalized_id(row[1])
        if not re.fullmatch(r'[A-Z]{2}', row[3]):
            raise ValueError('Unexpected source postal state')
        for value in row[4:]:
            ratio = Decimal(value)
            if not ratio.is_finite() or ratio < 0 or ratio > 1:
                raise ValueError('HUD ratio must be between zero and one')
        rows.append(row)
    return rows

def convert(args):
    workbook = args.input.read_bytes()
    if sha(workbook) != args.expected_sha256.lower():
        raise ValueError('Workbook SHA256 does not match the approved source')
    rows = read_workbook(args.input)
    if len(rows) != args.expected_rows:
        raise ValueError('Unexpected HUD source row count')
    keys = [(row[0], row[1]) for row in rows]
    if len(set(keys)) != len(keys):
        raise ValueError('Duplicate ZIP/GEOID pair in HUD source')
    grouped = defaultdict(list)
    for row in rows:
        grouped[row[0]].append(row)
    ratio_sums = {}
    for index, field in enumerate(FIELDS[4:], 4):
        sums = [sum(Decimal(row[index]) for row in value) for value in grouped.values()]
        if any(value != 0 and abs(value - 1) > Decimal('0.000001') for value in sums):
            raise ValueError('Unexpected nonzero ratio sum for ' + field)
        ratio_sums[field] = {'zeroSumZIPs': sum(value == 0 for value in sums), 'maxNonzeroDeviationFromOne': str(max((abs(value - 1) for value in sums if value != 0), default=Decimal(0)))}

    pinned = json.loads(args.catalog.read_text(encoding='utf8'))
    additions = json.loads(args.additions.read_text(encoding='utf8'))
    catalog = {county['fips']: {'fips': county['fips'], 'name': county['name'], 'state': county['state']} for county in pinned['counties']}
    for county in additions['counties']:
        if county['fips'] in catalog and catalog[county['fips']] != county:
            raise ValueError('Conflicting county name addition')
        catalog[county['fips']] = {'fips': county['fips'], 'name': county['name'], 'state': county['state']}
    source_geoids = {row[1] for row in rows}
    legacy = sorted(set(catalog) - source_geoids)
    counties = sorted([{**county, 'legacy': county['fips'] in legacy} for county in catalog.values()], key=lambda county: (county['state'], county['name'], county['fips']))
    unassigned = []
    for geoid in sorted(source_geoids - set(catalog)):
        selected = [row for row in rows if row[1] == geoid]
        unassigned.append({'geoid': geoid, 'postalStates': sorted({row[3] for row in selected}), 'ZIPs': sorted({row[0] for row in selected}), 'rowCount': len(selected), 'disposition': 'Preserved source geography; unavailable as a selectable county. No guessed name or repaired FIPS.'})
    result = {
        'formatVersion': 2,
        'metadata': {
            'id': 'hud-usps-q2-2026', 'sourceName': 'HUD-USPS ZIP-County Crosswalk',
            'sourcePeriod': args.period, 'sourceUrl': 'https://www.huduser.gov/portal/datasets/usps_crosswalk.html',
            'sourceFilename': args.input.name, 'sourceWorkbookSha256': sha(workbook), 'sourceRowCount': len(rows),
            'checkedDate': args.checked_date,
            'provenance': 'Imported from the user-provided HUD ZIP-COUNTY workbook. All source ZIP/GEOID/city/postal-state and four ratio fields are retained; IDs are padded to five digits. No address lookup or resident information is included.',
            'countyNamesVintage': 'Retained recovered county-name catalog plus official Census Current/ACS26 Connecticut planning regions. Prior references absent from this crosswalk remain labeled legacy for saved confirmations; absence is not a finding that a jurisdiction is retired.',
            'countyNameCatalogSource': pinned['metadata'],
            'countyNameAdditionsSource': {key: value for key, value in additions.items() if key != 'counties'},
            'zipCount': len(grouped), 'countyCount': len(counties), 'sourceGeoidCount': len(source_geoids),
            'splitZipCount': sum(len(value) > 1 for value in grouped.values()), 'maxCandidatesPerZIP': max(map(len, grouped.values())),
            'legacyCountyFips': legacy, 'unassignedGeographies': unassigned,
            'shareMethod': 'Display share is 100 times HUD RES_RATIO (residential addresses), with no rounding in the data and no fallback to TOT_RATIO. Business/other/total ratios remain separate source fields.',
            'allResidentialRatioZeroZIPs': sum(all(Decimal(row[4]) == 0 for row in value) for value in grouped.values()),
            'zeroRatioRowCounts': {field: sum(Decimal(row[index]) == 0 for row in rows) for index, field in enumerate(FIELDS[4:], 4)},
            'ratioSumStatistics': ratio_sums,
            'rowsSha256': sha(encoded(rows)), 'countyCatalogSha256': sha(encoded(counties)),
            'rowOrder': 'Original workbook row order', 'ratioEncoding': 'Original workbook decimal strings'
        },
        'rowFields': FIELDS, 'counties': counties, 'rows': rows
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(encoded(result) + b'\n')
    print(json.dumps({'output': args.output.name, 'formatVersion': 2, 'sourceRows': len(rows), 'ZIPs': len(grouped), 'countyCatalogEntries': len(counties), 'legacyCountyFips': legacy, 'unassignedGeoids': [entry['geoid'] for entry in unassigned], 'bytes': args.output.stat().st_size, 'sha256': sha(args.output.read_bytes())}))

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input', required=True, type=Path)
    parser.add_argument('--expected-sha256', default=DEFAULT_SHA256)
    parser.add_argument('--expected-rows', type=int, default=54570)
    parser.add_argument('--period', default='Q2 2026')
    parser.add_argument('--checked-date', default='2026-11-23')
    parser.add_argument('--catalog', type=Path, default=APP / 'vendor/county-name-catalog.json')
    parser.add_argument('--additions', type=Path, default=APP / 'vendor/county-catalog-additions.json')
    parser.add_argument('--output', type=Path, default=APP / 'vendor/zip-county.json')
    convert(parser.parse_args())
