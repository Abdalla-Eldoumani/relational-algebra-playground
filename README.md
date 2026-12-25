# Relational Algebra Playground

A web page for learning relational algebra. You build a query out of named steps and see what each step does to the data. It's a prototype for CPSC 471, the databases course at the University of Calgary.

![A join open in the page. Franklin Wong's tuple is marked in the result, and so are the department and the employee it was made from. Under the tables the page says that SQLite returned the same 4 tuples.](docs/join.png)

Open it at https://abdalla-eldoumani.github.io/relational-algebra-playground/

It runs in your browser and sends nothing anywhere. `index.html` is the whole tool in one file, so you can also download that file and open it with no internet connection.

## Checked against SQLite

`npm test` runs queries in this engine and in SQLite, which I didn't write, and compares the tuples. It needs Node and takes less than a minute.

```
npm install
npm test
```

It prints this:

```
122 steps of the examples and the exercise solutions return what SQLite returns
10,000 generated queries return what SQLite returns
18,213 of their result tuples can be made from the tuples they came from, and not without them
exercises: 34 right answers accepted and 75 wrong ones refused, 38 of them right on COMPANY by luck
```

The generated queries run on small random databases with NULLs in them. Queries that aren't legal algebra don't count towards the 10,000.

When you point at a tuple in a result, the page lights up the tuples it came from. The third line is a check on that. It runs the step again on only those tuples, where the result tuple has to come back, and then without them, where it has to be gone.

The last line is about the exercises. COMPANY is small, so a query that asks for the wrong thing can still return the right tuples. Its three managers are also its three supervisors, for example. The page runs your answer on a second set of company data too, and it has to be right on both.

## How it works

A query is a list of named steps. Each step applies one operation to a relation or to the result of an earlier step. The operations are select, project, rename, union, intersection, difference, Cartesian product, join, natural join, division, the three outer joins and aggregate functions.

The engine is plain JavaScript in `src/engine.js`. For every tuple in a result it remembers which input tuples made it. It also writes the query as SQL, and the page runs that in its own copy of SQLite, on the same data, and says whether the tuples match. You can read the query as a tree, as one expression or as that SQL.

Load a database opens your own schema and data files. The schema is the XML format BRACE uses, and `examples/` has a small library database to try. Save writes the query to a JSON file and Open reads it back. A query on a database you loaded carries that database with it.

## Limits

- The types are String, Number and Date.
- A table draws its first 250 tuples.
- A wrong answer to an exercise is still accepted if it happens to be right on both sets of company data.
- No licence has been chosen for the code yet.

## Changing it

The source is in `src/`. After a change, rebuild the page:

```
python build.py
```

That writes `index.html`. The fonts and SQLite are embedded in it, which is why the file is about 1.2 MB. Commit it too, because the live page is that file. Every push runs the tests and checks that `index.html` is what `src/` builds.

There's also a test that drives the page in Chrome with the network blocked:

```
pip install playwright
python tests/browser_test.py
```

## Two more course tools

The [AArch64 Playground](https://aarch64-playground.com) runs ARM assembly in the browser and shows which line broke, for CPSC 355. [Regex FSM](https://regex-fsm.vercel.app) turns a regular expression into a state machine, for CPSC 351.

## Credits

COMPANY is the sample database from Elmasri and Navathe, *Fundamentals of Database Systems*. Forestry is BRACE's default schema with tuples written for this page. The fonts are Atkinson Hyperlegible Next and STIX Two, both under the SIL Open Font License. SQLite runs in the page through sql.js 1.15.2. Their licence files are in `src/fonts/` and `src/vendor/`.
