/* Built-in databases. Each has a schema in BRACE's XML format and its tuples as arrays.
   The page turns the arrays into the data XML format and loads both through the XML loader. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RA_DBS = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const N = null;
  const company = {
    label: 'COMPANY',
    note: 'The COMPANY database from Elmasri and Navathe, Fundamentals of Database Systems.',
    schema: `<database name="COMPANY">
  <relation name="EMPLOYEE">
    <attribute name="Fname" type="String" desc="First name"/>
    <attribute name="Minit" type="String" desc="Middle initial"/>
    <attribute name="Lname" type="String" desc="Last name"/>
    <attribute name="Ssn" type="String" pk="Primary Key" desc="Social security number"/>
    <attribute name="Bdate" type="Date" desc="Birth date"/>
    <attribute name="Address" type="String" desc="Home address"/>
    <attribute name="Sex" type="String" desc="M or F"/>
    <attribute name="Salary" type="Number" desc="Yearly salary"/>
    <attribute name="Super_ssn" type="String" fk="EMPLOYEE.Ssn" desc="Ssn of the direct supervisor"/>
    <attribute name="Dno" type="Number" fk="DEPARTMENT.Dnumber" desc="Number of the department the employee works for"/>
  </relation>
  <relation name="DEPARTMENT">
    <attribute name="Dname" type="String" desc="Department name"/>
    <attribute name="Dnumber" type="Number" pk="Primary Key" desc="Department number"/>
    <attribute name="Mgr_ssn" type="String" fk="EMPLOYEE.Ssn" desc="Ssn of the department manager"/>
    <attribute name="Mgr_start_date" type="Date" desc="Date the manager started"/>
  </relation>
  <relation name="DEPT_LOCATIONS">
    <attribute name="Dnumber" type="Number" pk="Primary Key" fk="DEPARTMENT.Dnumber" desc="Department number"/>
    <attribute name="Dlocation" type="String" pk="Primary Key" desc="A location of the department"/>
  </relation>
  <relation name="PROJECT">
    <attribute name="Pname" type="String" desc="Project name"/>
    <attribute name="Pnumber" type="Number" pk="Primary Key" desc="Project number"/>
    <attribute name="Plocation" type="String" desc="Project location"/>
    <attribute name="Dnum" type="Number" fk="DEPARTMENT.Dnumber" desc="Number of the controlling department"/>
  </relation>
  <relation name="WORKS_ON">
    <attribute name="Essn" type="String" pk="Primary Key" fk="EMPLOYEE.Ssn" desc="Ssn of the employee"/>
    <attribute name="Pno" type="Number" pk="Primary Key" fk="PROJECT.Pnumber" desc="Project number"/>
    <attribute name="Hours" type="Number" desc="Hours per week on the project"/>
  </relation>
  <relation name="DEPENDENT">
    <attribute name="Essn" type="String" pk="Primary Key" fk="EMPLOYEE.Ssn" desc="Ssn of the employee"/>
    <attribute name="Dependent_name" type="String" pk="Primary Key" desc="First name of the dependent"/>
    <attribute name="Sex" type="String" desc="M or F"/>
    <attribute name="Bdate" type="Date" desc="Birth date"/>
    <attribute name="Relationship" type="String" desc="Relationship to the employee"/>
  </relation>
</database>`,
    rows: {
      EMPLOYEE: [
        [
          'John',
          'B',
          'Smith',
          '123456789',
          '1965-01-09',
          '731 Fondren, Houston, TX',
          'M',
          30000,
          '333445555',
          5,
        ],
        [
          'Franklin',
          'T',
          'Wong',
          '333445555',
          '1955-12-08',
          '638 Voss, Houston, TX',
          'M',
          40000,
          '888665555',
          5,
        ],
        [
          'Alicia',
          'J',
          'Zelaya',
          '999887777',
          '1968-01-19',
          '3321 Castle, Spring, TX',
          'F',
          25000,
          '987654321',
          4,
        ],
        [
          'Jennifer',
          'S',
          'Wallace',
          '987654321',
          '1941-06-20',
          '291 Berry, Bellaire, TX',
          'F',
          43000,
          '888665555',
          4,
        ],
        [
          'Ramesh',
          'K',
          'Narayan',
          '666884444',
          '1962-09-15',
          '975 Fire Oak, Humble, TX',
          'M',
          38000,
          '333445555',
          5,
        ],
        [
          'Joyce',
          'A',
          'English',
          '453453453',
          '1972-07-31',
          '5631 Rice, Houston, TX',
          'F',
          25000,
          '333445555',
          5,
        ],
        [
          'Ahmad',
          'V',
          'Jabbar',
          '987987987',
          '1969-03-29',
          '980 Dallas, Houston, TX',
          'M',
          25000,
          '987654321',
          4,
        ],
        ['James', 'E', 'Borg', '888665555', '1937-11-10', '450 Stone, Houston, TX', 'M', 55000, N, 1],
      ],
      DEPARTMENT: [
        ['Research', 5, '333445555', '1988-05-22'],
        ['Administration', 4, '987654321', '1995-01-01'],
        ['Headquarters', 1, '888665555', '1981-06-19'],
      ],
      DEPT_LOCATIONS: [
        [1, 'Houston'],
        [4, 'Stafford'],
        [5, 'Bellaire'],
        [5, 'Sugarland'],
        [5, 'Houston'],
      ],
      PROJECT: [
        ['ProductX', 1, 'Bellaire', 5],
        ['ProductY', 2, 'Sugarland', 5],
        ['ProductZ', 3, 'Houston', 5],
        ['Computerization', 10, 'Stafford', 4],
        ['Reorganization', 20, 'Houston', 1],
        ['Newbenefits', 30, 'Stafford', 4],
      ],
      WORKS_ON: [
        ['123456789', 1, 32.5],
        ['123456789', 2, 7.5],
        ['666884444', 3, 40],
        ['453453453', 1, 20],
        ['453453453', 2, 20],
        ['333445555', 2, 10],
        ['333445555', 3, 10],
        ['333445555', 10, 10],
        ['333445555', 20, 10],
        ['999887777', 30, 30],
        ['999887777', 10, 10],
        ['987987987', 10, 35],
        ['987987987', 30, 5],
        ['987654321', 30, 20],
        ['987654321', 20, 15],
        ['888665555', 20, N],
      ],
      DEPENDENT: [
        ['333445555', 'Alice', 'F', '1986-04-05', 'Daughter'],
        ['333445555', 'Theodore', 'M', '1983-10-25', 'Son'],
        ['333445555', 'Joy', 'F', '1958-05-03', 'Spouse'],
        ['987654321', 'Abner', 'M', '1942-02-28', 'Spouse'],
        ['123456789', 'Michael', 'M', '1988-01-04', 'Son'],
        ['123456789', 'Alice', 'F', '1988-12-30', 'Daughter'],
        ['123456789', 'Elizabeth', 'F', '1967-05-05', 'Spouse'],
      ],
    },
  };

  // A second set of tuples for the COMPANY schema, only for checking exercises. The names and numbers
  // are COMPANY's with the facts moved around, so a query that was right there by luck is wrong here.
  // No manager supervises anyone, two employees differ only in their Ssn, department 4 has no location
  // and controls three projects, and nobody works on ProductY.
  const smith = (ssn) => ['John', 'B', 'Smith', ssn, '1965-01-09', 'Houston, TX', 'M', 28000, '666884444', 5];
  const companyTwo = {
    ...company,
    rows: {
      EMPLOYEE: [
        ['Jennifer', 'S', 'Wallace', '987654321', '1961-06-20', 'Bellaire, TX', 'F', 48000, N, 1],
        ['Franklin', 'T', 'Wong', '333445555', '1955-12-08', 'Houston, TX', 'M', 55000, '987654321', 4],
        ['Joyce', 'A', 'English', '666884444', '1972-07-31', 'Houston, TX', 'F', 30001, '333445555', 5],
        smith('123456789'),
        smith('453453453'),
        ['John', 'B', 'Smith', '888665555', '1937-11-10', 'Houston, TX', 'M', 52000, '123456789', 1],
        ['Alicia', 'J', 'Zelaya', '999887777', '1968-01-19', 'Spring, TX', 'F', 30000, '888665555', 5],
        ['Alicia', 'A', 'Jabbar', '987987987', '1969-03-29', 'Houston, TX', 'F', 18000, N, 6],
      ],
      DEPARTMENT: [
        ['Administration', 5, '999887777', '1981-06-19'],
        ['Headquarters', 4, '453453453', '1988-05-22'],
        ['Research', 1, '987987987', '1995-01-01'],
        ['Marketing', 6, '987987987', '1999-03-01'],
      ],
      DEPT_LOCATIONS: [
        [1, 'Stafford'],
        [5, 'Bellaire'],
        [5, 'Houston'],
        [6, 'Houston'],
      ],
      PROJECT: [
        ['ProductX', 30, 'Houston', 4],
        ['ProductY', 3, 'Houston', 5],
        ['ProductZ', 2, 'Stafford', 4],
        ['Computerization', 1, 'Houston', 1],
        ['Reorganization', 10, 'Bellaire', 5],
        ['Newbenefits', 20, 'Bellaire', 4],
      ],
      WORKS_ON: [
        ['333445555', 30, 10],
        ['333445555', 2, 10],
        ['333445555', 20, 20],
        ['666884444', 30, N],
        ['666884444', 2, 7.5],
        ['666884444', 20, 5],
        ['666884444', 10, 20],
        ['987654321', 30, 25],
        ['987654321', 2, 10],
        ['987654321', 1, 5],
        ['123456789', 1, 40],
        ['453453453', 10, 40],
        ['999887777', 10, 30],
        ['999887777', 1, 10],
        ['987987987', 20, 35],
        ['987987987', 10, 5],
      ],
      DEPENDENT: [
        ['987654321', 'Abner', 'M', '1942-02-28', 'Spouse'],
        ['333445555', 'Elizabeth', 'F', '1967-05-05', 'Spouse'],
        ['666884444', 'Alice', 'F', '1996-04-05', 'Daughter'],
        ['666884444', 'Theodore', 'M', '1993-10-25', 'Son'],
        ['123456789', 'John', 'M', '1988-01-04', 'Son'],
        ['888665555', 'Joy', 'F', '1965-05-03', 'Daughter'],
      ],
    },
  };

  // Schema copied from BRACE's default file, unchanged. The tuples are sample data written for this prototype.
  const forestry = {
    label: 'Forestry',
    note: 'BRACE’s default schema, loaded unchanged. The tuples are sample data written for this prototype.',
    schema: `<database name="Forestry Database">
  <relation name="Species">
    <attribute name="speciesName" type="String" pk="Primary Key" desc="The species name"/>
    <attribute name="maxHt" type="Number" desc="The maximum height of a species"/>
  </relation>
  <relation name="Forest">
    <attribute name="forestName" type="String" pk="Primary Key" desc="The name of a forest"/>
    <attribute name="size" type="Number" desc="The area of the forest"/>
    <attribute name="location" type="String" desc="The location of the forest"/>
    <attribute name="altitude" type="Number" desc="The altitude of the forest"/>
  </relation>
  <relation name="Tree">
    <attribute name="treeNum" type="Number" pk="Primary Key" desc="The number of a tree"/>
    <attribute name="yearPlanted" type="Number" desc="The year the tree was planted"/>
    <attribute name="sName" type="String" fk="Species.SpeciesName" desc="The species of a tree; is foreign key referencing Species.SpeciesName"/>
    <attribute name="fName" type="String" fk="Forest.forestName" desc="The forest name of a tree; foreign key referencing Forest.forestName "/>
  </relation>
  <relation name="Measurement">
    <attribute name="measNum" type="Number" pk="Primary Key" desc="The number of a measurement"/>
    <attribute name="height" type="Number" desc="The height recorded in a measurement"/>
    <attribute name="month" type="Number" desc="The month when a measurement is recorded"/>
    <attribute name="year" type="Number" desc="The year when a measurement is recorded"/>
    <attribute name="tNum" type="Number" fk="Tree.treeNum" desc="The number of the tree number on which the measurement is carried; foreign key referencing Tree.treeNum"/>
  </relation>
</database>`,
    rows: {
      Species: [
        ['Lodgepole Pine', 50],
        ['White Spruce', 40],
        ['Trembling Aspen', 25],
        ['Douglas Fir', 75],
        ['Balsam Poplar', 30],
      ],
      Forest: [
        ['Kananaskis', 4200, 'Alberta', 1700],
        ['Elbow Valley', 950, 'Alberta', 1500],
        ['Cypress Hills', 400, 'Saskatchewan', 1200],
        ['Kootenay', 1400, 'British Columbia', 1100],
      ],
      Tree: [
        [1, 1998, 'Lodgepole Pine', 'Kananaskis'],
        [2, 2004, 'White Spruce', 'Kananaskis'],
        [3, 2011, 'Trembling Aspen', 'Kananaskis'],
        [4, 1987, 'Douglas Fir', 'Kootenay'],
        [5, 2015, 'Lodgepole Pine', 'Kootenay'],
        [6, 2001, 'White Spruce', 'Elbow Valley'],
        [7, 2009, 'Lodgepole Pine', 'Elbow Valley'],
        [8, 1995, 'Lodgepole Pine', 'Cypress Hills'],
        [9, 2018, 'Trembling Aspen', 'Cypress Hills'],
        [10, 2006, 'Douglas Fir', 'Kananaskis'],
      ],
      Measurement: [
        [1, 14.2, 6, 2020, 1],
        [2, 15.1, 6, 2022, 1],
        [3, 16.0, 7, 2024, 1],
        [4, 9.4, 6, 2022, 2],
        [5, 10.3, 7, 2024, 2],
        [6, 6.8, 7, 2024, 3],
        [7, 31.5, 5, 2021, 4],
        [8, 32.2, 5, 2023, 4],
        [9, 4.1, 8, 2023, 5],
        [10, 11.7, 6, 2022, 6],
        [11, 8.9, 6, 2022, 7],
        [12, 9.6, 7, 2024, 7],
        [13, 17.3, 9, 2021, 8],
        [14, 12.5, 7, 2024, 10],
      ],
    },
  };

  function attrsOf(schema) {
    const out = {};
    let cur = null;
    schema.split('\n').forEach((line) => {
      const r = /<relation name="([^"]+)"/.exec(line);
      if (r) {
        cur = r[1];
        out[cur] = [];
      }
      const a = /<attribute name="([^"]+)"/.exec(line);
      if (a && cur) out[cur].push(a[1]);
    });
    return out;
  }
  const x = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function dataXml(d) {
    const attrs = attrsOf(d.schema),
      out = ['<data database="' + d.label + '">'];
    for (const rel of Object.keys(d.rows)) {
      out.push('  <relation name="' + rel + '">');
      // One value per line once a tuple is too wide to read on one line.
      for (const row of d.rows[rel]) {
        const vals = row.map((v, i) =>
          v === null
            ? '<value attribute="' + attrs[rel][i] + '" null="true"/>'
            : '<value attribute="' + attrs[rel][i] + '">' + x(v) + '</value>',
        );
        out.push(
          vals.length <= 3
            ? '    <tuple>' + vals.join(' ') + '</tuple>'
            : '    <tuple>\n' + vals.map((v) => '      ' + v).join('\n') + '\n    </tuple>',
        );
      }
      out.push('  </relation>');
    }
    out.push('</data>');
    return out.join('\n');
  }
  return { list: { company, forestry }, companyTwo, dataXml };
});
