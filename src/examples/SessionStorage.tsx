import React, { useEffect, useState } from "react";
import lionxStorage from "../lib";

const SessionStorage = () => {
  const [user, setUser] = useState({});

  useEffect(() => {
    const storeData = new lionxStorage("sessionStorage");
    storeData.set("user", { name: "john" });
    setUser(storeData.get("user") || {});
    return () => storeData.destroy();
  }, []);
  

  return (
    <div>
      <h2>sessionStorage Data:</h2>
      <pre>
        {JSON.stringify(user)}
      </pre>
    </div>
  )
}

export default SessionStorage