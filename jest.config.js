module.exports = {
  preset: 'jest-expo',
  testPathIgnorePatterns: ['/node_modules/', '/backend/'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@unimodules|unimodules|sentry-expo|native-base|react-navigation|@react-navigation/.*|@reduxjs/toolkit|react-redux|immer|redux|redux-thunk|reselect))',
  ],
};
