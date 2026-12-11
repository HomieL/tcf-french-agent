# Word forms (Lexique 3.83)

`forms.json` is derived from **Lexique 3.83** (Boris New, Christophe Pallier et al., http://www.lexique.org),
licensed **CC BY-SA 4.0** (https://creativecommons.org/licenses/by-sa/4.0/). It is filtered and reformatted
by `scripts/grading/build_morph.py`, and this derived file is shared under the same licence. Credited on `/credits`.

Used by the offline grader (`src/lib/grading/`, design in `docs/grading.md`). Rebuild with:

    python -I -X utf8 scripts/grading/build_morph.py <path>/Lexique383/Lexique383.tsv src/lib/content/morph/forms.json
