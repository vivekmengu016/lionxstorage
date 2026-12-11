# lionxStorage Roadmap

## Encryption and Custom Storage (Next Release)
- [x] **Encryption Support**: AES-GCM encryption when a secret is provided. The secret is bound to the instance name.
- [ ] **Custom Storage Adapter**: Allow users to use custom storage adapters beyond the default options.

## Batch Operations and Event System
- [x] **Batch Operations**: `setMany`, `getMany`, and `removeMany` perform bulk reads and writes.
- [x] **Event System**: `onInit` and `onWrite` hooks. `onWrite` receives the key and value so the app can send them to its own remote.

## Querying and Expiry Notifications
- [ ] **Querying Support for indexedDB**: Enhance indexedDB support with more complex querying.
- [x] **Expiry**: `ttl` and `expires` drop values on read. Use `onWrite` to mirror that removal to a remote.

## Cross-Tab Communication and Advanced Configuration
- [ ] **Cross-Tab Communication**: Support communication between tabs or windows.
- [ ] **Advanced Configuration Options**: Allow users to configure advanced settings like cache size and eviction policies.

## Compatibility Improvements and Documentation
- [x] **Compatibility Updates**: ESM, CommonJS, and the jsDelivr browser build (`dist/lionxstorage.js`). The same API works in React, plain HTML, and Node.
- [x] **Documentation Enhancements**: README covers React and HTML setup, each storage type, hooks, bulk reads and writes, debug, encryption, and server use.

## Future Considerations
- [ ] **Enhanced TypeScript Support**: Further enhance TypeScript typings for improved development experience.
- [ ] **Performance Optimizations**: Identify and implement optimizations for better performance.
- [ ] **User-Requested Features**: Implement features based on user feedback and requests.