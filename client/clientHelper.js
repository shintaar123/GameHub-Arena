const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const path = require('path');

const PROTO_PATH = path.join(__dirname, '../proto/gamehub.proto');

function createClients() {
  const packageDef = protoLoader.loadSync(PROTO_PATH, {
    keepCase: true,
    longs:    String,
    enums:    String,
    defaults: true,
    oneofs:   true,
  });
  const proto = grpc.loadPackageDefinition(packageDef).gamehub;
  const addr  = 'localhost:50051';
  const creds = grpc.credentials.createInsecure();

  return {
    auth:  new proto.AuthService(addr, creds),
    lobby: new proto.LobbyService(addr, creds),
    game:  new proto.GameService(addr, creds),
    admin: new proto.AdminService(addr, creds),
  };
}

function call(client, method, request) {
  return new Promise((resolve, reject) => {
    client[method](request, (err, response) => {
      if (err) return reject(err);
      resolve(response);
    });
  });
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

module.exports = { createClients, call, sleep };