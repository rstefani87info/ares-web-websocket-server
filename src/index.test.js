import { aReSInit, Server, ServerRoute } from './index.js';
import { ARESFeature } from '@ares/core/feature.js';
import { jest } from '@jest/globals';
// eslint-disable-next-line no-unused-vars
import { WebSocketServer } from 'ws';
// eslint-disable-next-line no-unused-vars
import { createServer } from 'http';

globalThis.tryTo = (fn, fallback) => {
    try {
        return fn();
    }
    // eslint-disable-next-line no-unused-vars
    catch (e) {
        return fallback;
    }
};
globalThis.normalizeVersionNumber = (v) => v;

describe('WebSocket Server Module', () => {
    let mockAReS;

    beforeEach(() => {
        mockAReS = { uuid: 'ares-uuid' };
        jest.clearAllMocks();
    });

    describe('aReSInit', () => {
        it('should attach webSocketServer and startWebSocketServer to aReS instance', () => {
            aReSInit(mockAReS);
            expect(mockAReS.webSocketServer).toBeDefined();
            expect(typeof mockAReS.startWebSocketServer).toBe('function');
            expect(Object.keys(mockAReS.webSocketServersSettings).length).toBe(1);
        });

        it('should not override existing webSocketServer', () => {
            const existingServer = {};
            mockAReS.webSocketServer = existingServer;
            aReSInit(mockAReS);
            expect(mockAReS.webSocketServer).toBe(existingServer);
        });
        
        it('should handle array of settings', () => {
            mockAReS.webSocketServerConfig = [{ port: 3000 }, { port: 4000 }];
            aReSInit(mockAReS);
            expect(Object.keys(mockAReS.webSocketServersSettings)).toEqual(['3000', '4000']);
            expect(mockAReS.webSocketServersSettings['3000']).toBeInstanceOf(Server);
            expect(mockAReS.webSocketServersSettings['4000']).toBeInstanceOf(Server);
        });
        
        it('should throw error for invalid port', () => {
            mockAReS.webSocketServerConfig = [{ port: 'invalid' }];
            // eslint-disable-next-line max-nested-callbacks
            expect(() => aReSInit(mockAReS)).toThrow("invalidPort");
        });
    });

    describe('Server', () => {
        it('should initialize and inherit ARESFeature', () => {
            const server = new Server(mockAReS, { name: 'testWsServer', port: 8080 });
            expect(server).toBeInstanceOf(ARESFeature);
            expect(server.port).toBe(8080);
            expect(server.uuid.startsWith('ares-uuid.')).toBe(true);
        });

        it('should throw when executed directly', async () => {
            const server = new Server(mockAReS, { name: 'testWsServer', port: 8080 });
            await expect(server.execute({}, {})).rejects.toThrow("serverCannotBeExecutedDirectly");
        });

        it('should register routes and wrap in ServerRoute', () => {
            const mockHandler = jest.fn();
            const server = new Server(mockAReS, {
                name: 'testWsServer',
                port: 8080,
                routes: [
                    { name: 'testRoute', event: 'message', handler: mockHandler }
                ]
            });
            
            const route = server.getRoute('testRoute');
            expect(route).toBeInstanceOf(ServerRoute);
            expect(typeof server.webSocketServer.on).toBe('function');
        });
    });

    describe('ServerRoute', () => {
        it('should execute handler correctly', async () => {
            const mockHandler = jest.fn().mockResolvedValue('ok');
            const server = new Server(mockAReS, { name: 'testWsServer', port: 8080 });
            const route = new ServerRoute(mockAReS, { name: 'testRoute', handler: mockHandler }, server);
            
            const result = await route.execute({ args: ['arg1', 'arg2'] }, {});
            
            expect(mockHandler).toHaveBeenCalledWith('arg1', 'arg2');
            expect(result).toBe('ok');
        });

        it('should throw if handler is not a function', async () => {
            const server = new Server(mockAReS, { name: 'testWsServer', port: 8080 });
            const route = new ServerRoute(mockAReS, { name: 'testRoute', handler: 'not-a-function' }, server);
            
            await expect(route.execute({}, {})).rejects.toThrow("actionMustBeAFunction");
        });
    });
});
