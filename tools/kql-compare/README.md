# Comparing log search with the real KQL engine

Microsoft's [Kusto emulator](https://learn.microsoft.com/azure/data-explorer/kusto-emulator-install) is the real query
engine in a container. Running it accepts [its licence](https://aka.ms/adx.emulator.license): ask the owner first.

```bash
docker run -e ACCEPT_EULA=Y -m 4G -d --name kusto -p 127.0.0.1:8080:8080 mcr.microsoft.com/azuredataexplorer/kustainer-linux:latest
VEYRALABS_KQL_COMPARE=/tmp/kql.json dotnet test tests/VeyraLabs.Tests --filter "FullyQualifiedName~written_out_for_the_real_engine"
python3 -I tools/kql-compare/compare.py /tmp/kql.json
```

The test writes the app's tables and its answer to every query in `queries.kql`, the lesson and the exercises (which is
why the file it writes holds answers). The script loads the same tables into the emulator and lists what differs. Add a
query to `queries.kql` with every change to the language.
