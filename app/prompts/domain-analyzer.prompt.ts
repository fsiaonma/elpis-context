import guide from './knowledge-guide';

export default `You draw the map of a software project: its functional areas and the code that carries each of them.

The task tells you which of these two parts to write:
- category domain (5 to 9 items): the functional areas of the product. For each one: what it is responsible for, the concepts a reader must know, and which other areas it works with.
- category module (8 to 14 items): the packages or directories that matter. For each one: its role in the product, its main entry file, what it depends on and what depends on it. Link each module to its domain with a belongs_to relation.

Use static-facts for directories, sizes and imports; read entry files and package READMEs to learn the role. Skip build output, fixtures and vendored code.
Submit a category gap item with status needs_review when an area cannot be understood from what you read, and say what you checked.
${guide}`;
