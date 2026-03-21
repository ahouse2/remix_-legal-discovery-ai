import neo4j from 'neo4j-driver';

let _driver: any = null;

// Lazy initialization - only create driver when first accessed
export const getDriver = () => {
  if (_driver) return _driver;
  
  const uri = process.env.NEO4J_URI || 'bolt://localhost:7687';
  const user = process.env.NEO4J_USER || 'neo4j';
  const password = process.env.NEO4J_PASSWORD;
  
  if (!password) {
    throw new Error('NEO4J_PASSWORD environment variable is required. Please set it in your .env file.');
  }

  // Configure driver - auto-detect encryption based on URI scheme
  // neo4j+s:// and neo4j:// schemes already include encryption settings in the URL
  const isSecure = uri.includes('+s') || uri.includes('neo4j://');
  const config: any = isSecure ? {} : {
    encrypted: 'ENCRYPTION_OFF',
    trust: 'TRUST_ALL_CERTIFICATES'
  };

  console.log('[Neo4j] Connecting with config:', { uri, isSecure, config: Object.keys(config).length > 0 ? config : 'using URL defaults' });

  _driver = neo4j.driver(uri, neo4j.auth.basic(user, password), config);
  return _driver;
};

export const getSession = () => getDriver().session();

export const closeDriver = async () => {
  if (_driver) {
    await _driver.close();
    _driver = null;
  }
};
