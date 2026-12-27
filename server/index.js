const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const path = require('path');

const authService  = require('./authService');
const lobbyService = require('./lobbyService');
const gameService  = require('./gameService');
const adminService = require('./adminService');

const PROTO_PATH = path.join(__dirname, '../proto/gamehub.proto');
const packageDef = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs:    String,
  enums:    String,
  defaults: true,
  oneofs:   true,
});
const proto = grpc.loadPackageDefinition(packageDef).gamehub;

const state = {
  players:       new Map(),
  lobbies:       new Map(),
  games:         new Map(),
  lobbyWatchers: new Map(),
  chatStreams:    new Map(),
};

function main() {
  const server = new grpc.Server();

  server.addService(proto.AuthService.service,  authService.createHandlers(state));
  server.addService(proto.LobbyService.service, lobbyService.createHandlers(state));
  server.addService(proto.GameService.service,  gameService.createHandlers(state));
  server.addService(proto.AdminService.service, adminService.createHandlers(state));

  server.bindAsync(
    '0.0.0.0:50051',
    grpc.ServerCredentials.createInsecure(),
    (err, port) => {
      if (err) {
        console.error('Server gagal start:', err.message);
        process.exit(1);
      }
      console.log('================================================');
      console.log('  GameHub Arena — gRPC Server');
      console.log(`  Berjalan di port ${port}`);
      console.log('  Services: AuthService, LobbyService, GameService, AdminService');
      console.log('================================================');
    }
  );
}

main();