import React, { useEffect, useState } from "react";
import lionxStorage from "../lib";

const IndexedDBStorage = () => {
  const [user, setUser] = useState({});
  const [fruits, setFruits] = useState({});
  

  useEffect(() => {
    let active = true;
    const indexedDBSDK = new lionxStorage("indexedDB", "userData", 1);

    const getIndexedDBData = async () => {
      try {
        await indexedDBSDK.init(["user", "fruits"]);
        await indexedDBSDK.set("user", { id: 1, name: "John" });
        const retrieveUsersData = await indexedDBSDK.get("user");
        if (active) setUser(retrieveUsersData);

        await indexedDBSDK.set("fruits", { id: 123, name: "Apple", price: 200 });
        await indexedDBSDK.set("fruits", { id: 124, name: "Banana", price: 100 });
        await indexedDBSDK.set("fruits", { id: 125, name: "Cherry", price: 150 });
        const retrieveFruitsData = await indexedDBSDK.get("fruits");
        if (active) setFruits(retrieveFruitsData);
      } catch (error) {
        console.log("IndexedDB caught error : ", error);
      }
    };

    getIndexedDBData();
    return () => {
      active = false;
      indexedDBSDK.destroy();
    };
  }, []);
  

  return (
    <div>
      <h2>indexedDB Data:</h2>
      <h3>Users:</h3>
      <pre>
        {JSON.stringify(user)}
      </pre>
      <h3>Fruits:</h3>
      <pre>
        {JSON.stringify(fruits)}
      </pre>
    </div>
  )
}

export default IndexedDBStorage