class Emitter {
  subscribers = [];

  subscribe = (subscriber) => {
    this.subscribers.push(subscriber);

    return () => {
      const index = this.subscribers.indexOf(subscriber);

      if (index > -1) {
        this.subscribers.splice(index, 1);
      }
    };
  };

  publish = (data) => {
    this.subscribers.forEach((subscriber) => subscriber(data));
  };
}

export { Emitter };
