# Relational Algebra Playground

A web page for building relational algebra queries one step at a time and seeing what each step does to the data. It is a prototype for CPSC 471 (database systems) at the University of Calgary.

Open it at https://abdalla-eldoumani.github.io/relational-algebra-playground/

It runs entirely in the browser and sends nothing anywhere. `index.html` is the whole tool in one file, so you can also download that file and open it with no internet connection.

## What it does

- A query is a list of named steps. Each step applies one operation to a relation or to the result of an earlier step.
- The selected step shows its input and its result side by side. Point at a tuple to see which tuples it came from.
- There are fourteen operations: select, project, rename, union, intersection, difference, Cartesian product, join, natural join, division, the three outer joins and aggregate functions.
- The lower panel shows the query as a tree, as an expression and as SQL. The SQL is run in SQLite inside the page on the same data, and the page says whether SQLite returned the same tuples.
- Load a database opens your own schema and data files. The schema is the XML format BRACE uses. `examples/` has a small library database to try.
- Save writes the query to a JSON file and Open reads it back. A query on a database you loaded carries that database with it.
- Ten exercises on the COMPANY database check your answer by comparing tuples, so any correct query is accepted.

## Limits

- The types are String, Number and Date.
- A table draws its first 250 tuples.
- No licence has been chosen for the code yet.

## Changing it

The source is in `src/`. After a change, rebuild the page:

```
python build.py
```

That writes `index.html`. The fonts and SQLite are embedded in it, which is why the file is about 1.2 MB.

## Tests

The engine is tested against SQLite on fixed queries and on 9,000 generated ones:

```
npm install
npm test
```

The browser test drives the page in Chrome with the network blocked:

```
pip install playwright
python tests/browser_test.py
```

## Credits

COMPANY is the sample database from Elmasri and Navathe, *Fundamentals of Database Systems*. Forestry is BRACE's default schema with tuples written for this page. The fonts are Atkinson Hyperlegible Next and STIX Two, both under the SIL Open Font License. SQLite runs in the page through sql.js 1.15.2. Their licence files are in `src/fonts/` and `src/vendor/`.
