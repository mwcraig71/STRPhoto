import { beacon } from "@/lib/startupTrace";
import { Text, View } from "react-native";

beacon("min-index-module-loaded");

export default function MinimalTest() {
  beacon("min-index-rendered");
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "#0a7d4f",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ fontSize: 28, color: "#fff", fontWeight: "700" }}>
        MINIMAL TEST OK
      </Text>
      <Text style={{ fontSize: 16, color: "#fff", marginTop: 12 }}>
        If you can read this, the base app runs.
      </Text>
    </View>
  );
}
