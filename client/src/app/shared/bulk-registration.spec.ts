import { parseRegistrationFile, readRegistrationField } from './bulk-registration';

describe('bulk registration file parsing', () => {
  it('parses CSV headers and quoted field values', async () => {
    const file = new File(
      ['First Name,Last Name,Phone Number,Aadhaar Number\nAva,"Doe, Jr.",0123456789,001234567890'],
      'students.csv',
      { type: 'text/csv' }
    );

    const [{ values: row }] = await parseRegistrationFile(file);

    expect(readRegistrationField(row, 'firstName')).toBe('Ava');
    expect(readRegistrationField(row, 'lastName')).toBe('Doe, Jr.');
    expect(readRegistrationField(row, 'phoneNumber')).toBe('0123456789');
    expect(readRegistrationField(row, 'adhaar', 'aadhaar number')).toBe('001234567890');
  });

  it('uses the supplied column order when CSV data has no header row', async () => {
    const file = new File(
      [
        '"Affan","","Ansari","20","1234567890","111111111111"\n' +
          '"Aun","","Shaikh","21","1234567890","111111111111"',
      ],
      'students.csv',
      { type: 'text/csv' }
    );

    const rows = await parseRegistrationFile(file, [
      'firstName',
      'middleName',
      'lastName',
      'rollNumber',
      'phoneNumber',
      'adhaar',
    ]);

    expect(rows.length).toBe(2);
    expect(rows[0].rowNumber).toBe(1);
    expect(rows[0].values['firstname']).toBe('Affan');
    expect(rows[0].values['middlename']).toBe('');
    expect(rows[0].values['lastname']).toBe('Ansari');
    expect(rows[0].values['rollnumber']).toBe('20');
    expect(rows[0].values['phonenumber']).toBe('1234567890');
    expect(rows[0].values['adhaar']).toBe('111111111111');
    expect(rows[1].values['firstname']).toBe('Aun');
  });

  it('rejects unsupported file types', async () => {
    const file = new File(['data'], 'students.xls');

    await expectAsync(parseRegistrationFile(file)).toBeRejectedWithError(
      'Choose a .csv or .xlsx file.'
    );
  });

  it('rejects files that exceed the row limit', async () => {
    const data = [
      'firstName,lastName',
      ...Array.from({ length: 251 }, (_, index) => `Student${index},Example`),
    ].join('\n');
    const file = new File([data], 'students.csv');

    await expectAsync(parseRegistrationFile(file)).toBeRejectedWithError(
      'A maximum of 250 records can be imported at once.'
    );
  });
});
