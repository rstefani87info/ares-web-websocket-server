import { isIterable, indexBy } from "@ares/data-arrays";
import { WebSocketServer } from 'ws';
import { createServer } from 'http';
import { ARESFeature } from "@ares/core/feature.js";

/**
 * @description doclets.index.aReSInit
 * @param {Object} aReS
 */
export function aReSInit(aReS) {
  if (aReS.webSocketServer) {return;}

  aReS.webSocketServersSettings = aReS.webSocketServersSettings || aReS.webSocketServerConfig || [];

  if (!isIterable(aReS.webSocketServersSettings) && typeof aReS.webSocketServersSettings === 'object') {
    aReS.webSocketServersSettings = Object.entries(aReS.webSocketServersSettings).map(([port, value]) => {
        const portNumber = Number(port);
        if (Number.isNaN(portNumber)) {throw new Error("invalidPort");}
        return { ...value, port: portNumber };
    });
  }

  const configArray = Array.isArray(aReS.webSocketServersSettings) ? aReS.webSocketServersSettings : Array.from(aReS.webSocketServersSettings);
  if (configArray.length === 0) {
    configArray.push({ port: 0, routes: [] });
  }

  const servers = configArray.map(setting => {
    const portNumber = Number(setting.port);
    setting.port = portNumber;
    if (Number.isNaN(portNumber)) {
      throw new Error("invalidPort");
    }
    if (!setting.name) {setting.name = `websocket_server_${portNumber}`;}
    return new Server(aReS, setting);
  });
  
  aReS.webSocketServersSettings = indexBy(servers, 'port');

  const firstServer = Object.values(aReS.webSocketServersSettings)[0];
  if (firstServer) {
      aReS.webSocketServer = firstServer.webSocketServer;
      aReS.startWebSocketServer = firstServer.startWebSocketServer;
  }
}

/**
 * @description doclets.index.Server
 */
export class Server extends ARESFeature {
  constructor(aReS, settings) {
    super(aReS, settings, null, 'webSocketServers');
    this.initServer();
  }

  get uuid() {
    return `${this.aReS.uuid}.${super.uuid}`;
  }

  get routes() {
    return this.settings.routes || {};
  }
  
  get port() {
    return this.settings.port;
  }

  execute() {
    throw new Error("serverCannotBeExecutedDirectly");
  }

  initServer() {
    const wss = new WebSocketServer({ noServer: true });
    
    this.webSocketServer = wss;
    this.startWebSocketServer = (port) => {
      return new Promise((resolve) => {
        const server = createServer();
        server.on('upgrade', (request, socket, head) => {
          wss.handleUpgrade(request, socket, head, (ws) => {
            wss.emit('connection', ws, request);
          });
        });

        this.webSocketServerInstance = server.listen(port || this.port, () => {
          resolve(this);
        });
      });
    };
    
    this.getPort = () => {
      const address = this.webSocketServerInstance?.address();
      if (!address) {return null;}
      return typeof address === "string" ? address : address.port;
    };

    this.initRoutes();
  }

  initRoutes() {
    this.settings.routes = this.#normalizeRoutes(this.routes);

    for (const key in this.settings.routes) {
      const routeSetting = this.settings.routes[key];
      const routeFeature = this.getRoute(key);
      
      const eventName = routeSetting.event || key;
      this.webSocketServer.on(eventName, async (...args) => {
          try {
              await routeFeature.execute({ args }, { isWebSocketEvent: true, event: eventName });
          } catch (error) {
              // eslint-disable-next-line no-console
              console.error(error);
          }
      });
    }
  }

  #normalizeRoutes(routesSource) {
    const routesObj = {};
    if (isIterable(routesSource)) {
      for (const route of routesSource) {
        if (route) {
          routesObj[route.name] = route;
        }
      }
    } else if (routesSource && typeof routesSource === "object") {
      for (const key in routesSource) {
        const route = routesSource[key];
        if (route) {
          if (route.name !== key) {
            route.name = key;
          }
          routesObj[key] = route;
        }
      }
    }
    return routesObj;
  }

  getRoute(routeName) {
    const routeSetting = this.routes[routeName];
    if (!routeSetting) {throw new Error("routeNotFound");}
    return new ServerRoute(this.aReS, routeSetting, this);
  }
}

/**
 * @description doclets.index.ServerRoute
 */
export class ServerRoute extends ARESFeature {
  #server;

  /**
   * @param {Object} aReS
   * @param {Object} settings
   * @param {Server} server
   * @param {ServerRoute} [callerRoute]
   */
  constructor(aReS, settings, server, callerRoute) {
    super(aReS, settings, callerRoute);
    this.#server = server;
  }

  get uuid() {
    return `${this.server.uuid}.${super.uuid}`;
  }

  get server() {
    return this.#server;
  }
  
  get serverName() {
    return this.server.name;
  }

  get action() {
    return async (aReS, data = {}, metadata = {}) => {
      metadata.serverRouteUuid = this.uuid;
      metadata.serverUuid = this.server.uuid;
      metadata.aReSUuid = this.aReS.uuid;
      
      const handler = this.settings.handler;
      if (typeof handler !== "function") {
          throw new Error("actionMustBeAFunction");
      }
      
      const { args } = data;
      const ret = await handler(...(args || []));
      
      return typeof this.settings.action === "function" ? this.settings.action(aReS, ret, metadata) : ret;
    }
  }

  /**
   * @param {Object} data
   * @param {Object} [metadata={}]
   * @returns {Promise<*>}
   */
  execute(data, metadata = {}) {
    if (typeof metadata !== "object") {metadata = { _metadata: metadata };}
    metadata.caller = this;
    return super.execute(data, metadata);
  }
}
