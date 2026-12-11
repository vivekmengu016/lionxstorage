import React, { useEffect, useState } from "react";
import lionxStorage from "../lib";

const LocalStorage = () => {
  const [user, setUser] = useState({});

  useEffect(() => {
    const storeData = new lionxStorage("localStorage");
    storeData.set("user", { name: "john" });
    setUser(storeData.get("user") || {});
    return () => storeData.destroy();
  }, []);

  return (
    <div>
      <h2>localStorage Data:</h2>
      <pre>
        {JSON.stringify(user)}
      </pre>
    </div>
  )
}

export default LocalStorage