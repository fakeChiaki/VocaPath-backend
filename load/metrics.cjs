const http = require('node:http');
const { performance } = require('node:perf_hooks');
const client = require('prom-client');

client.collectDefaultMetrics();

let previous = performance.eventLoopUtilization();
new client.Gauge({
  name: 'nodejs_eventloop_utilization',
  help: 'Fracción del tiempo en que el hilo principal estuvo ocupado',
  collect() {
    const current = performance.eventLoopUtilization();
    this.set(performance.eventLoopUtilization(current, previous).utilization);
    previous = current;
  },
});

http
  .createServer(async (_req, res) => {
    res.setHeader('Content-Type', client.register.contentType);
    res.end(await client.register.metrics());
  })
  .listen(9464);
