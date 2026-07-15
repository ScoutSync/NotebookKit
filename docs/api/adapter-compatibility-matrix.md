# Integration Compatibility Matrix

| Integration | NotebookKit API | Persistence Adapter | Tool Plugin | Conformance Tests |
| --- | --- | --- | --- | --- |
| In-memory runtime | v2.0 | yes (`createInMemoryPersistenceAdapter`) | yes (`createMarkdownEchoTool`) | passing |
| Zeppelin | v2.0 | optional (host-chosen) | yes (`createZeppelinToolPlugin`) | passing |
| Jupyter | v2.0 | optional (host-chosen) | yes (`createJupyterToolPlugin`) | passing |
