# SDXorg XMILE test models

A subset of the [SDXorg test-models](https://github.com/SDXorg/test-models)
suite (commit `21aab02739dc5187bc9564e4d3de14e575905d2f`), MIT licensed (see
`LICENSE`). Each folder holds the XMILE file(s) and the expected output
(`output.csv` or `output.tab`) produced by the reference tool.

`tests/engine/xmileConformance.test.js` imports each file, runs it in Loop,
and checks the results against the expected output, both directly and after
an export to XMILE and back.

The rest of the suite was checked by hand when this subset was chosen (see
ADR-048). The folders left out either need something Loop does not do
(Stella's non-negative stock semantics, division by zero returning 0) or
were converted from Vensim by a tool that left `???` placeholders or lost
macro definitions, so no importer could reproduce them.
